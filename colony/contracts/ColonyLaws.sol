// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title ColonyLaws
/// @notice The colony's laws of nature and its register of lives, on Sepolia. Only the colony's
/// Bloxchain governed account may write; inside that account, roles decide who may ask it to:
/// the referee (code) records births, deaths and fitness; agents may only propose laws; changing
/// a law is a held action the owner approves. An agent can never write its own fitness.
contract ColonyLaws {
    address public immutable colony;

    struct Life {
        string dna;
        string parent;
        string hedera;
        uint64 born;
        uint64 died;
        int256 fitness; // growth since birth, in millionths
        string cause;
    }

    mapping(bytes32 => int256) public law;
    mapping(string => Life) private _lives;
    string[] public names;

    event Birth(string name, string dna, string parent, string hedera);
    event Death(string name, string cause);
    event Fitness(string name, int256 fitness);
    event LawProposed(bytes32 indexed key, int256 value, address indexed by);
    event LawSet(bytes32 indexed key, int256 value);

    error OnlyColony(address caller);
    error Unknown(string name);

    modifier onlyColony() {
        if (msg.sender != colony) revert OnlyColony(msg.sender);
        _;
    }

    constructor(address colony_) {
        colony = colony_;
    }

    function recordBirth(string calldata name, string calldata dna, string calldata parent, string calldata hedera) external onlyColony {
        _lives[name] = Life(dna, parent, hedera, uint64(block.timestamp), 0, 0, "");
        names.push(name);
        emit Birth(name, dna, parent, hedera);
    }

    function recordDeath(string calldata name, string calldata cause) external onlyColony {
        Life storage l = _lives[name];
        if (l.born == 0) revert Unknown(name);
        l.died = uint64(block.timestamp);
        l.cause = cause;
        emit Death(name, cause);
    }

    function recordFitness(string calldata name, int256 fitness) external onlyColony {
        Life storage l = _lives[name];
        if (l.born == 0) revert Unknown(name);
        l.fitness = fitness;
        emit Fitness(name, fitness);
    }

    function setLaw(bytes32 key, int256 value) external onlyColony {
        law[key] = value;
        emit LawSet(key, value);
    }

    /// anyone (an agent, the app) may propose; only the colony can apply
    function proposeLaw(bytes32 key, int256 value) external {
        emit LawProposed(key, value, msg.sender);
    }

    function life(string calldata name) external view returns (Life memory) {
        return _lives[name];
    }

    function population() external view returns (uint256) {
        return names.length;
    }
}
