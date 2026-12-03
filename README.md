# Amor Launchpad

A mobile-friendly testnet launchpad workspace for **GIWA Sepolia**.

## Current status

This repository contains the initial frontend foundation:
- Responsive Amor Launchpad interface
- Injected browser-wallet connection
- GIWA Sepolia network add/switch flow
- GIWA Sepolia explorer and Ammora documentation links
- Separate Launch, Swap, and Liquidity workspace panels

**On-chain launch, swap, and liquidity transactions are intentionally not enabled yet.** They require verification of the current Ammora deployment manifest, qualified launch configuration, recipient addresses, and supported route/pool addresses. Do not substitute guessed addresses or the known unsafe launch configuration.

## Network

- Chain: GIWA Sepolia
- Chain ID: 91342
- RPC: https://sepolia-rpc.giwa.io
- Explorer: https://sepolia-explorer.giwa.io
- Native currency: testnet ETH

## Run locally

Requires Node.js 22 or newer.

```bash
npm install
npm run dev
```

Create a production build:

```bash
npm run build
npm run preview
```

## Safety and configuration checklist

Before enabling any transaction flow:

1. Re-check the current Ammora SDK guide and deployed contract manifest.
2. Verify a qualified GIWA Sepolia graduation policy and its exact configuration hash.
3. Do not use the warned-about Registry/configuration combination described in the Ammora launchpad guide.
4. Verify all owner/partner/receiver addresses from trusted project sources.
5. Verify the exact swap route and liquidity pool contracts.
6. Implement transaction previews, explicit wallet confirmation, receipt parsing, and failure handling.
7. Test with test tokens only. Never enter a seed phrase or private key into this website.

The public GIWA Sepolia RPC is rate-limited and is intended for testnet use.
