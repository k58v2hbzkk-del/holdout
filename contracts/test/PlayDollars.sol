// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice Rehearsals only: stands in for Zama's USDCMock, so the app can be tried on a laptop.
contract PlayDollars is ERC20("Play USDC", "pUSDC") {
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}

/// @notice Rehearsals only: stands in for Zama's cUSDCMock.
contract PlayWrapper is ZamaMultiChainConfig, ERC7984ERC20Wrapper {
    constructor(IERC20 dollars) ERC7984("Play cUSDC", "pcUSDC", "") ERC7984ERC20Wrapper(dollars) {}
}
