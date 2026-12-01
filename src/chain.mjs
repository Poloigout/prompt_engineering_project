import { createPublicClient, http, isAddress, zeroAddress } from 'viem';

export const BORROWING_POSITION_ABI = [
  {
    type: 'function',
    name: 'position',
    stateMutability: 'view',
    inputs: [],
    outputs: [
      { name: 'collateralQuantity', type: 'uint256' },
      { name: 'debtCents', type: 'uint256' },
      { name: 'thresholdPercent', type: 'uint256' }
    ]
  }
];

export class RpcUnavailableError extends Error {
  constructor(message, code = 'RPC_UNAVAILABLE') {
    super(message);
    this.name = 'RpcUnavailableError';
    this.code = code;
    this.statusCode = 503;
  }
}

/**
 * Create a read-only blockchain position reader backed by viem@2.
 * Verifies chainId, fetches latest blockNumber with cacheTime: 0,
 * and reads position() pinned to that exact block.
 */
export function createPositionReader({
  rpcUrl,
  contractAddress,
  expectedChainId = 31337,
  networkName = 'Anvil Local',
  timeoutMs = 5000
}) {
  const client = rpcUrl
    ? createPublicClient({
        transport: http(rpcUrl, {
          timeout: timeoutMs,
          retryCount: 0
        })
      })
    : null;

  return async function readPositionSnapshot() {
    if (!client) {
      throw new RpcUnavailableError(
        'RPC endpoint is not configured. Set RPC_URL in your environment.',
        'RPC_NOT_CONFIGURED'
      );
    }

    if (!contractAddress || !isAddress(contractAddress) || contractAddress === zeroAddress) {
      throw new RpcUnavailableError(
        'Contract address is missing or invalid. Set CONTRACT_ADDRESS to a deployed BorrowingPosition contract.',
        'CONTRACT_NOT_CONFIGURED'
      );
    }

    let chainId;
    try {
      chainId = await client.getChainId();
    } catch {
      throw new RpcUnavailableError(
        'Unable to connect to the EVM RPC node. Check that Anvil is running and try again.'
      );
    }

    if (Number(chainId) !== Number(expectedChainId)) {
      throw new RpcUnavailableError(
        `Unexpected chain ID: expected ${expectedChainId}, received ${chainId}.`,
        'CHAIN_ID_MISMATCH'
      );
    }

    let blockNumber;
    let result;
    try {
      blockNumber = await client.getBlockNumber({ cacheTime: 0 });
      result = await client.readContract({
        address: contractAddress,
        abi: BORROWING_POSITION_ABI,
        functionName: 'position',
        blockNumber
      });
    } catch {
      throw new RpcUnavailableError(
        'Unable to read BorrowingPosition contract state on the configured RPC node.'
      );
    }

    const [collateralQuantity, debtCents, thresholdPercent] = result;

    if (collateralQuantity <= 0n || thresholdPercent === 0n || thresholdPercent > 100n) {
      throw new RpcUnavailableError(
        'Contract returned invalid position parameters.',
        'INVALID_ONCHAIN_DATA'
      );
    }

    return {
      network: networkName,
      chainId: Number(chainId),
      address: contractAddress,
      block: blockNumber.toString(),
      collateralQuantity: collateralQuantity.toString(),
      debtCents: debtCents.toString(),
      thresholdPercent: thresholdPercent.toString()
    };
  };
}
