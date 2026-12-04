import { createAppKit } from "@reown/appkit/react";
import type { AppKitNetwork } from "@reown/appkit/networks";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { defineChain } from "viem";

export const giwaSepolia = defineChain({
  id: 91342,
  name: "GIWA Sepolia",
  nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://sepolia-rpc.giwa.io"] } },
  blockExplorers: { default: { name: "GIWA Explorer", url: "https://sepolia-explorer.giwa.io" } },
  testnet: true,
});

// AppKit's bundled viem type can differ from the app's viem type. The
// runtime fields below follow AppKit's CAIP network shape for eip155:91342.
export const appKitGiwaSepolia = {
  ...giwaSepolia,
  id: 91342,
  chainNamespace: "eip155",
  caipNetworkId: "eip155:91342",
} as unknown as AppKitNetwork;

export const reownProjectId = import.meta.env.VITE_REOWN_PROJECT_ID ?? "";
const networks = [giwaSepolia] as const;
const appKitNetworks: [AppKitNetwork, ...AppKitNetwork[]] = [appKitGiwaSepolia];

export const wagmiAdapter = new WagmiAdapter({
  networks: appKitNetworks,
  projectId: reownProjectId || "00000000000000000000000000000000",
});

export const appKit = createAppKit({
  adapters: [wagmiAdapter],
  networks: appKitNetworks,
  defaultNetwork: appKitGiwaSepolia,
  projectId: reownProjectId || "00000000000000000000000000000000",
  metadata: {
    name: "Amor Launchpad",
    description: "Testnet token launch workspace on GIWA Sepolia",
    url: typeof window !== "undefined" ? window.location.origin : "https://amor-launchpad.vercel.app",
    icons: ["https://amor-launchpad.vercel.app/favicon.ico"],
  },
  features: { analytics: false },
});
