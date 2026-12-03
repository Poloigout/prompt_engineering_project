// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title BorrowingPosition
/// @notice Position d'emprunt pedagogique en lecture seule : un collateral,
///         une dette en centimes et un seuil de liquidation en pourcentage.
/// @dev Le contrat ne connait aucun prix. Le prix hypothetique est applique
///      par l'API (src/risk.mjs) avec de l'arithmetique entiere.
contract BorrowingPosition {
    error InvalidCollateralQuantity();
    error InvalidThresholdPercent();

    /// @dev Nombre entier de tokens de collateral (> 0).
    uint256 private immutable _collateralQuantity;
    /// @dev Dette en centimes de dollar (>= 0). 120000 = 1 200,00 $.
    uint256 private immutable _debtCents;
    /// @dev Seuil de liquidation en pourcentage entier (1 a 100).
    uint256 private immutable _thresholdPercent;

    constructor(
        uint256 collateralQuantity,
        uint256 debtCents,
        uint256 thresholdPercent
    ) {
        if (collateralQuantity == 0) revert InvalidCollateralQuantity();
        if (thresholdPercent == 0 || thresholdPercent > 100) {
            revert InvalidThresholdPercent();
        }
        _collateralQuantity = collateralQuantity;
        _debtCents = debtCents;
        _thresholdPercent = thresholdPercent;
    }

    /// @notice Retourne (collateralQuantity, debtCents, thresholdPercent).
    function position() external view returns (uint256, uint256, uint256) {
        return (_collateralQuantity, _debtCents, _thresholdPercent);
    }
}
