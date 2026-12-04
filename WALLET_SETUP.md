# Wallet connection setup

Amor Launchpad uses EIP-6963 discovery for injected EVM wallets and Reown AppKit with WalletConnect for mobile wallet connections.

## Configure Reown

1. Create an AppKit project in the Reown dashboard: https://dashboard.reown.com/
2. Copy its public Project ID.
3. In Vercel, open the Amor Launchpad project settings and add:
   - Name: `VITE_REOWN_PROJECT_ID`
   - Value: your Reown Project ID
   - Environments: Production and Preview
4. Redeploy the Vercel deployment after saving the variable.

The Project ID is a public client identifier, not a wallet private key or seed phrase. Never put a private key or recovery phrase in a Vercel environment variable.

Without this ID, direct EIP-1193 injected-wallet connections remain available where the browser exposes a wallet provider, but WalletConnect through Reown is not enabled.

## Network

The wallet adapter is configured for GIWA Sepolia only (chain ID 91342). Keep all testing on this test network.
