import { createPublicClient, defineChain, http } from "viem";
import {
  getAmmoraV4ConfigAtBlock,
  getAmmoraV4NextConfigId,
  giwaSepoliaAutoRouteDeployment,
  giwaSepoliaAutoRoute,
  resolveAmmoraFinalizedHead,
  verifyAmmoraV4CoreAtBlock,
} from "@ammora-protocol/sdk";

export const GIWA_SEPOLIA_CHAIN_ID = 91342;
export const AMMORA_DEPLOYMENT = giwaSepoliaAutoRouteDeployment;

const chain = defineChain({
  id: GIWA_SEPOLIA_CHAIN_ID,
  name: "GIWA Sepolia",
  nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://sepolia-rpc.giwa.io"] } },
  blockExplorers: {
    default: { name: "GIWA Explorer", url: "https://sepolia-explorer.giwa.io" },
  },
  testnet: true,
});

export const ammoraPublicClient = createPublicClient({
  chain,
  transport: http("https://sepolia-rpc.giwa.io", { retryCount: 0 }),
});

export type AmmoraConfigSnapshot = Awaited<
  ReturnType<typeof getAmmoraV4ConfigAtBlock>
>;

export async function readRecentConfigs(limit = 10): Promise<{
  blockNumber: bigint;
  nextConfigId: bigint;
  configs: AmmoraConfigSnapshot[];
}> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new Error("Config page size must be between 1 and 20.");
  }

  const actualChainId = await ammoraPublicClient.getChainId();
  if (actualChainId !== GIWA_SEPOLIA_CHAIN_ID) {
    throw new Error(`RPC chain mismatch: expected 91342, received ${actualChainId}.`);
  }

  const blockNumber = await resolveAmmoraFinalizedHead(
    [ammoraPublicClient as never],
    giwaSepoliaAutoRoute.finality,
  );
  const launch = AMMORA_DEPLOYMENT.contracts.launch;
  await verifyAmmoraV4CoreAtBlock(ammoraPublicClient as never, {
    configRegistry: launch.configRegistry,
    launchFactory: launch.factory,
    graduationAdapter: launch.graduationAdapter,
    feePolicy: launch.feePolicy,
  }, blockNumber);
  const registry = launch.configRegistry;
  const nextConfigId = await getAmmoraV4NextConfigId(
    ammoraPublicClient as never,
    registry,
    blockNumber,
  );
  const lastId = nextConfigId > 1n ? nextConfigId - 1n : 0n;
  const firstId = lastId > BigInt(limit) ? lastId - BigInt(limit) + 1n : 1n;
  const configs: AmmoraConfigSnapshot[] = [];

  for (let id = firstId; id <= lastId; id += 1n) {
    configs.push(await getAmmoraV4ConfigAtBlock(
      ammoraPublicClient as never,
      registry,
      id,
      blockNumber,
    ));
    if (id < lastId) {
      await new Promise((resolve) => window.setTimeout(resolve, 650));
    }
  }

  return { blockNumber, nextConfigId, configs };
}
