// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @notice Tests only. OpenZeppelin's ERC-7984 with an open mint. The live app uses Zama's own test dollars.
contract PlayUSD is ZamaMultiChainConfig, ERC7984 {
    constructor() ERC7984("Play USD", "pUSD", "") {}

    function mint(address to, uint64 amount) external {
        _mint(to, FHE.asEuint64(amount));
    }
}
