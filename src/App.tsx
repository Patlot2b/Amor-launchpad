import { useEffect, useState } from "react";
import { createWalletClient, custom, formatEther } from "viem";
import { defineChain } from "viem";

const giwaSepolia = defineChain({
  id: 91342,
  name: "GIWA Sepolia",
  nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://sepolia-rpc.giwa.io"] } },
  blockExplorers: { default: { name: "GIWA Explorer", url: "https://sepolia-explorer.giwa.io" } },
  testnet: true,
});

type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
};

declare global {
  interface Window { ethereum?: EthereumProvider }
}

type WalletState = { address: string; chainId: number } | null;

const shortAddress = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;

export default function App() {
  const [wallet, setWallet] = useState<WalletState>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("Connect a wallet to get started on GIWA Sepolia.");

  async function connectWallet() {
    if (!window.ethereum) {
      setNotice("No browser wallet detected. Open this site in a wallet-enabled browser.");
      return;
    }
    setBusy(true);
    try {
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" }) as string[];
      const chainHex = await window.ethereum.request({ method: "eth_chainId" }) as string;
      setWallet(accounts[0] ? { address: accounts[0], chainId: Number.parseInt(chainHex, 16) } : null);
      setNotice("Wallet connected. Switch to GIWA Sepolia to use the testnet workspace.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Wallet connection was cancelled.");
    } finally {
      setBusy(false);
    }
  }

  async function switchNetwork() {
    if (!window.ethereum) return;
    setBusy(true);
    try {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: "0x1649e",
          chainName: "GIWA Sepolia",
          nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: ["https://sepolia-rpc.giwa.io"],
          blockExplorerUrls: ["https://sepolia-explorer.giwa.io"],
        }],
      });
      const chainHex = await window.ethereum.request({ method: "eth_chainId" }) as string;
      setWallet((current) => current ? { ...current, chainId: Number.parseInt(chainHex, 16) } : current);
      setNotice("GIWA Sepolia selected. Only use test tokens in this environment.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not switch network.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!window.ethereum) return;
    const updateAccounts = (...args: unknown[]) => {
      const accounts = args[0] as string[];
      setWallet((current) => accounts?.[0] ? { address: accounts[0], chainId: current?.chainId ?? 0 } : null);
    };
    const updateChain = (...args: unknown[]) => {
      const chain = args[0] as string;
      setWallet((current) => current ? { ...current, chainId: Number.parseInt(chain, 16) } : current);
    };
    window.ethereum.on?.("accountsChanged", updateAccounts);
    window.ethereum.on?.("chainChanged", updateChain);
    return () => {
      window.ethereum?.removeListener?.("accountsChanged", updateAccounts);
      window.ethereum?.removeListener?.("chainChanged", updateChain);
    };
  }, []);

  const onTargetNetwork = wallet?.chainId === giwaSepolia.id;

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Amor Launchpad home">
          <span className="brand-mark">A</span><span>amor<span className="brand-light">.</span></span>
        </a>
        <div className="top-actions">
          <span className="network-pill"><i /> GIWA Sepolia</span>
          <button className="wallet-button" onClick={connectWallet} disabled={busy}>
            {busy ? "Please wait…" : wallet ? shortAddress(wallet.address) : "Connect wallet"}
          </button>
        </div>
      </header>

      <section className="hero">
        <div className="eyebrow"><span className="eyebrow-line" /> TESTNET LAUNCHPAD</div>
        <h1>Ideas deserve<br /><em>a launch.</em></h1>
        <p className="hero-copy">A simple home for creating tokens and exploring on-chain markets on GIWA Sepolia.</p>
        <div className="hero-actions">
          <button className="primary-button" onClick={wallet ? switchNetwork : connectWallet}>
            {wallet ? (onTargetNetwork ? "Network connected" : "Switch to GIWA Sepolia") : "Connect wallet"} <span>↗</span>
          </button>
          <a className="text-link" href="https://sepolia-explorer.giwa.io" target="_blank" rel="noreferrer">Explore GIWA <span>↗</span></a>
        </div>
        <div className="hero-art" aria-hidden="true"><div className="orb orb-one" /><div className="orb orb-two" /><div className="orb-core">a<span>✳</span></div><div className="orbit orbit-one" /><div className="orbit orbit-two" /></div>
      </section>

      <section className="workspace">
        <div className="section-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h2>Build something <em>new.</em></h2></div><span className="testnet-tag">TESTNET ONLY</span></div>
        <div className="feature-grid">
          <article className="feature-card launch-card">
            <div className="card-top"><span className="card-icon">✳</span><span className="card-index">01 / CREATE</span></div>
            <h3>Token launch</h3><p>Prepare a token launch with the Ammora launch flow.</p>
            <button className="disabled-action" disabled>Coming after config verification <span>↗</span></button>
          </article>
          <article className="feature-card">
            <div className="card-top"><span className="card-icon">↗</span><span className="card-index">02 / TRADE</span></div>
            <h3>Swap</h3><p>Swap supported test tokens once the approved route is configured.</p>
            <button className="disabled-action" disabled>Route not configured <span>↗</span></button>
          </article>
          <article className="feature-card">
            <div className="card-top"><span className="card-icon">◈</span><span className="card-index">03 / LIQUIDITY</span></div>
            <h3>Liquidity</h3><p>Review pool information and liquidity tools for test assets.</p>
            <button className="disabled-action" disabled>Pool config pending <span>↗</span></button>
          </article>
        </div>
      </section>

      <section className="status-panel">
        <div><div className="eyebrow">NETWORK STATUS</div><h3>{onTargetNetwork ? "You're on the right network." : "One network. Test assets only."}</h3><p>{notice}</p></div>
        <div className="status-meta"><span><i className={onTargetNetwork ? "live-dot" : ""} /> {onTargetNetwork ? "CONNECTED" : "AWAITING CONNECTION"}</span><a href="https://sepolia-explorer.giwa.io" target="_blank" rel="noreferrer">GIWA Explorer ↗</a></div>
      </section>

      <footer><span>AMOR LAUNCHPAD</span><span>Built for experiments on GIWA Sepolia · <a href="https://docs.ammora.org/" target="_blank" rel="noreferrer">Ammora docs ↗</a></span></footer>
    </main>
  );
}
