// Hardhat is only used for in-process tests: a fork of Sepolia (FORK=1) to rehearse the
// Bloxchain + ENSv2 + ERC-8004 setup against the real deployed contracts without spending ETH.
module.exports = {
  solidity: "0.8.28",
  networks: {
    hardhat: {
      hardfork: "prague",
      chainId: 11155111,
      blockGasLimit: 200_000_000,
      allowUnlimitedContractSize: false,
      throwOnTransactionFailures: false,
      forking: process.env.FORK === "1" ? { url: process.env.SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com" } : undefined,
      chains: { 11155111: { hardforkHistory: { cancun: 0, prague: 1 } } },
    },
  },
};
