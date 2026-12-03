import { createAppKit } from "@reown/appkit/react";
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

export const reownProjectId = import.meta.env.VITE_REOWN_PROJECT_ID ?? "";
const networks = [giwaSepolia] as const;
export const wagmiAdapter = new WagmiAdapter({
  networks: [...networks],
  projectId: reownProjectId || "00000000000000000000000000000000",
});

export const appKit = createAppKit({
  adapters: [wagmiAdapter],
  networks: [...networks],
  defaultNetwork: giwaSepolia,
  projectId: reownProjectId || "00000000000000000000000000000000",
  metadata: {
    name: "Amor Launchpad",
    description: "Testnet token launch workspace on GIWA Sepolia",
    url: typeof window !== "undefined" ? window.location.origin : "https://amor-launchpad.vercel.app",
    icons: ["https://amor-launchpad.vercel.app/favicon.ico"],
  },
  features: { analytics: false },
});
