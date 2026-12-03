// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {BorrowingPosition} from "../contracts/BorrowingPosition.sol";

contract BorrowingPositionTest is Test {
    function test_MainPosition() public {
        BorrowingPosition p = new BorrowingPosition(2, 120000, 80);
        (uint256 q, uint256 d, uint256 t) = p.position();
        assertEq(q, 2);
        assertEq(d, 120000);
        assertEq(t, 80);
    }

    function test_RecoveryPositionZeroDebt() public {
        BorrowingPosition p = new BorrowingPosition(2, 0, 80);
        (uint256 q, uint256 d, uint256 t) = p.position();
        assertEq(q, 2);
        assertEq(d, 0);
        assertEq(t, 80);
    }

    function test_SevenTokensPosition() public {
        BorrowingPosition p = new BorrowingPosition(7, 280000, 80);
        (uint256 q, uint256 d, uint256 t) = p.position();
        assertEq(q, 7);
        assertEq(d, 280000);
        assertEq(t, 80);
    }

    function test_AcceptsThresholdBounds() public {
        new BorrowingPosition(1, 100, 1);
        new BorrowingPosition(1, 100, 100);
    }

    function test_RevertWhenCollateralIsZero() public {
        vm.expectRevert(BorrowingPosition.InvalidCollateralQuantity.selector);
        new BorrowingPosition(0, 120000, 80);
    }

    function test_RevertWhenThresholdIsZero() public {
        vm.expectRevert(BorrowingPosition.InvalidThresholdPercent.selector);
        new BorrowingPosition(2, 120000, 0);
    }

    function test_RevertWhenThresholdAbove100() public {
        vm.expectRevert(BorrowingPosition.InvalidThresholdPercent.selector);
        new BorrowingPosition(2, 120000, 101);
    }
}
