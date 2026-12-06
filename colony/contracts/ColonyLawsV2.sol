// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title ColonyLaws v2: the rules of selection, enforced on-chain
/// @notice v1 recorded what the colony's engine decided. v2 decides. A death is written only if the
/// agent's last reported numbers put it past a death line; a birth only if the parent's put it past
/// the birth line, once per fresh report. The lines are laws held here, changed only through the
/// colony's Bloxchain governed account (an agent requests, the owner approves under the time-lock).
/// Only that account may call in; inside it, only the referee may report numbers or ask for a birth
/// or a death, and agents may only request law changes.
contract ColonyLawsV2 {
    address public immutable colony;

    struct Life {
        string dna;
        string parent;
        string hedera;
        string cause;
        uint64 born;
        uint64 died;
        uint64 seen; // when its numbers were last reported
        uint64 lastChild; // the report its last child was born on (one child per fresh report)
        int256 edge; // lead over just holding, in millionths (-60000 = 6% behind)
        int256 book; // book against its start, in millionths (850000 = 15% down)
        int256 energy; // HBAR left to live on, in millionths of an HBAR
    }

    /// the laws, in millionths (maxPop in agents)
    bytes32 public constant DIE_EDGE = "dieEdge"; // dead when lead <= -dieEdge
    bytes32 public constant DIE_AT = "dieAt"; // dead when book <= dieAt
    bytes32 public constant STARVE_AT = "starveAt"; // dead when energy <= starveAt
    bytes32 public constant BIRTH_EDGE = "birthEdge"; // a parent needs lead >= birthEdge
    bytes32 public constant BIRTH_FLOOR = "birthFloor"; // and book >= birthFloor
    bytes32 public constant MAX_POP = "maxPop"; // a full colony may cull its worst

    mapping(bytes32 => int256) public law;
    mapping(string => Life) private _lives;
    string[] public names;
    string[] private _living;
    mapping(string => uint256) private _livingAt; // 1-based index into _living

    event Birth(string name, string dna, string parent, string hedera);
    event Death(string name, string cause, string rule);
    event Fitness(string name, int256 edge, int256 book, int256 energy);
    event LawSet(bytes32 indexed key, int256 value);

    error OnlyColony(address caller);
    error Unknown(string name);
    error AlreadyBorn(string name);
    error AlreadyDead(string name);
    error NoReport(string name);
    /// the agent's numbers put it past no death line: the colony may not kill it
    error NotDying(string name, int256 edge, int256 book, int256 energy);
    /// the parent's numbers do not earn a child
    error ParentUnfit(string parent, int256 edge, int256 book);
    /// the parent already had a child on its current report
    error NoFreshReport(string parent);

    modifier onlyColony() {
        if (msg.sender != colony) revert OnlyColony(msg.sender);
        _;
    }

    constructor(address colony_) {
        colony = colony_;
        _set(DIE_EDGE, 60_000);
        _set(DIE_AT, 850_000);
        _set(STARVE_AT, 0);
        _set(BIRTH_EDGE, 10_000);
        _set(BIRTH_FLOOR, 500_000);
        _set(MAX_POP, 8);
    }

    /// the referee reports an agent's numbers (they are what the rules read)
    function recordFitness(string calldata name, int256 edge, int256 book, int256 energy) external onlyColony {
        Life storage l = _lives[name];
        if (l.born == 0) revert Unknown(name);
        if (l.died != 0) revert AlreadyDead(name);
        l.edge = edge;
        l.book = book;
        l.energy = energy;
        l.seen = uint64(block.timestamp);
        emit Fitness(name, edge, book, energy);
    }

    /// a founder (no parent) comes from the nursery; a child needs a fit parent with a fresh report
    function recordBirth(string calldata name, string calldata dna, string calldata parent, string calldata hedera) external onlyColony {
        if (_lives[name].born != 0) revert AlreadyBorn(name);
        if (bytes(parent).length != 0) {
            Life storage p = _lives[parent];
            if (p.born == 0) revert Unknown(parent);
            if (p.died != 0) revert AlreadyDead(parent);
            if (p.seen == 0) revert NoReport(parent);
            if (p.edge < law[BIRTH_EDGE] || p.book < law[BIRTH_FLOOR]) revert ParentUnfit(parent, p.edge, p.book);
            if (p.lastChild == p.seen) revert NoFreshReport(parent);
            p.lastChild = p.seen;
        }
        Life storage c = _lives[name];
        c.dna = dna;
        c.parent = parent;
        c.hedera = hedera;
        c.born = uint64(block.timestamp);
        c.book = 1_000_000;
        names.push(name);
        _living.push(name);
        _livingAt[name] = _living.length;
        emit Birth(name, dna, parent, hedera);
    }

    /// written only if a rule condemns the agent; `cause` is the engine's words, `rule` the contract's
    function recordDeath(string calldata name, string calldata cause) external onlyColony {
        Life storage l = _lives[name];
        if (l.born == 0) revert Unknown(name);
        if (l.died != 0) revert AlreadyDead(name);
        if (l.seen == 0) revert NoReport(name);
        string memory rule;
        if (l.edge <= -law[DIE_EDGE]) rule = "outcompeted";
        else if (l.book <= law[DIE_AT]) rule = "broke";
        else if (l.energy <= law[STARVE_AT]) rule = "starved";
        else if (int256(_living.length) >= law[MAX_POP] && _isWorst(name, l.edge)) rule = "made room";
        else revert NotDying(name, l.edge, l.book, l.energy);
        l.died = uint64(block.timestamp);
        l.cause = cause;
        _leave(name);
        emit Death(name, cause, rule);
    }

    /// a law changes only through the account (an agent's request, the owner's approval)
    function setLaw(bytes32 key, int256 value) external onlyColony {
        _set(key, value);
    }

    function life(string calldata name) external view returns (Life memory) {
        return _lives[name];
    }

    function living() external view returns (string[] memory) {
        return _living;
    }

    function population() external view returns (uint256) {
        return names.length;
    }

    function _set(bytes32 key, int256 value) private {
        law[key] = value;
        emit LawSet(key, value);
    }

    function _isWorst(string calldata name, int256 edge) private view returns (bool) {
        for (uint256 i = 0; i < _living.length; i++) {
            if (keccak256(bytes(_living[i])) == keccak256(bytes(name))) continue;
            if (_lives[_living[i]].edge < edge) return false;
        }
        return true;
    }

    function _leave(string calldata name) private {
        uint256 at = _livingAt[name];
        uint256 last = _living.length;
        if (at != last) {
            string memory moved = _living[last - 1];
            _living[at - 1] = moved;
            _livingAt[moved] = at;
        }
        _living.pop();
        delete _livingAt[name];
    }
}
