import { useEffect, useState } from "react";
import { defineChain } from "viem";
import { readRecentConfigs, type AmmoraConfigSnapshot } from "./lib/ammora";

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
const shortHash = (value: string) => `${value.slice(0, 10)}…${value.slice(-8)}`;
const displayAmount = (value: bigint | number | string) => String(value);

export default function App() {
  const [wallet, setWallet] = useState<WalletState>(null);
  const [busy, setBusy] = useState(false);
  const [configs, setConfigs] = useState<AmmoraConfigSnapshot[]>([]);
  const [blockNumber, setBlockNumber] = useState("");
  const [nextConfigId, setNextConfigId] = useState("");
  const [configError, setConfigError] = useState("");
  const [notice, setNotice] = useState("Connect a wallet to view the GIWA Sepolia workspace.");

  async function loadConfigs() {
    setBusy(true);
    setConfigError("");
    try {
      const result = await readRecentConfigs(10);
      setConfigs(result.configs);
      setBlockNumber(result.blockNumber.toString());
      setNextConfigId(result.nextConfigId.toString());
    } catch (error) {
      setConfigError(error instanceof Error ? error.message : "Could not read Ammora configs.");
    } finally {
      setBusy(false);
    }
  }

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
      setNotice("Wallet connected. This interface is read-only; no transaction will be requested.");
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
          chainId: "0x164ce",
          chainName: "GIWA Sepolia",
          nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: ["https://sepolia-rpc.giwa.io"],
          blockExplorerUrls: ["https://sepolia-explorer.giwa.io"],
        }],
      });
      const chainHex = await window.ethereum.request({ method: "eth_chainId" }) as string;
      setWallet((current) => current ? { ...current, chainId: Number.parseInt(chainHex, 16) } : current);
      setNotice("GIWA Sepolia selected. This workspace does not submit transactions.");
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

  useEffect(() => { void loadConfigs(); }, []);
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
        <div className="eyebrow"><span className="eyebrow-line" /> TESTNET WORKSPACE</div>
        <h1>Ideas deserve<br /><em>a launch.</em></h1>
        <p className="hero-copy">Explore Ammora launch configurations on GIWA Sepolia. Wallet connection is optional for this read-only preview.</p>
        <div className="hero-actions">
          <button className="primary-button" onClick={wallet ? switchNetwork : connectWallet}>
            {wallet ? (onTargetNetwork ? "Network connected" : "Switch to GIWA Sepolia") : "Connect wallet"} <span>↗</span>
          </button>
          <a className="text-link" href="https://sepolia-explorer.giwa.io" target="_blank" rel="noreferrer">Explore GIWA <span>↗</span></a>
        </div>
        <div className="hero-art" aria-hidden="true"><div className="orb orb-one" /><div className="orb orb-two" /><div className="orb-core">a<span>✳</span></div><div className="orbit orbit-one" /><div className="orbit orbit-two" /></div>
      </section>

      <section className="workspace">
        <div className="section-heading">
          <div><div className="eyebrow">AMMORA ON-CHAIN DATA</div><h2>Launch <em>configurations.</em></h2></div>
          <button className="wallet-button" onClick={() => void loadConfigs()} disabled={busy}>{busy ? "Reading…" : "Refresh data ↻"}</button>
        </div>
        <div className="status-panel">
          <div><div className="eyebrow">READ-ONLY STATUS</div><h3>{configError ? "Could not load configurations" : configs.length ? "Connected to Ammora registry" : "Loading registry data"}</h3>
            <p>{configError || (blockNumber ? `Snapshot block ${blockNumber} · Next Config ID ${nextConfigId} · Latest ${configs.length} entries` : "Reading the GIWA Sepolia registry at a fixed block.")}</p></div>
          <div className="status-meta"><span><i className={configError ? "" : "live-dot"} /> {configError ? "READ ERROR" : "READ ONLY"}</span><a href="https://sepolia-explorer.giwa.io" target="_blank" rel="noreferrer">GIWA Explorer ↗</a></div>
        </div>
        {configs.length > 0 && <div className="config-list">{configs.map((entry) => (
          <article className="config-row" key={entry.configId.toString()}>
            <div className="config-main">
              <span className="config-id">CONFIG #{entry.configId.toString()}</span>
              <strong>{entry.enabled ? "Enabled on-chain" : "Disabled on-chain"}</strong>
              <span className="config-hash">{shortHash(entry.configHash)}</span>
              <span className="config-review">BASE THRESHOLD CHECK: {BigInt(entry.config.migrationBaseThreshold) === 0n ? "ZERO — REVIEW STILL REQUIRED" : "NON-ZERO — DO NOT USE"}</span>
            </div>
            <div className="config-details">
              <span>Owner <b>{shortAddress(entry.identity.owner)}</b></span>
              <span>Fee recipient <b>{shortAddress(entry.identity.feeClaimer)}</b></span>
              <span>Token decimals <b>{entry.config.tokenDecimals}</b></span>
              <span>Base threshold <b>{displayAmount(entry.config.migrationBaseThreshold)}</b></span>
              <span>Quote threshold <b>{displayAmount(entry.config.migrationQuoteThreshold)}</b></span>
              <span>Total supply <b>{displayAmount(entry.config.totalSupply)}</b></span>
              <span>Graduation mode <b>{entry.config.migrationMode === 0 ? "Concentrated" : String(entry.config.migrationMode)}</b></span>
            </div>
            <p className="config-caution">On-chain values only. This check does not qualify a Config for a new launch.</p>
            <a href={`https://sepolia-explorer.giwa.io/address/${entry.identity.owner}`} target="_blank" rel="noreferrer">View owner ↗</a>
          </article>
        ))}</div>}
        <div className="feature-grid">
          <article className="feature-card launch-card"><div className="card-top"><span className="card-icon">✳</span><span className="card-index">01 / CREATE</span></div><h3>Token launch</h3><p>Launch creation remains unavailable until an eligible config and full transaction path are independently reviewed.</p><button className="disabled-action" disabled>Not enabled in this preview <span>↗</span></button></article>
          <article className="feature-card"><div className="card-top"><span className="card-icon">↗</span><span className="card-index">02 / TRADE</span></div><h3>Swap</h3><p>Trading actions are not connected to this read-only registry explorer.</p><button className="disabled-action" disabled>Read-only preview <span>↗</span></button></article>
          <article className="feature-card"><div className="card-top"><span className="card-icon">◈</span><span className="card-index">03 / LIQUIDITY</span></div><h3>Liquidity</h3><p>Pool and liquidity transaction tools are not enabled in this preview.</p><button className="disabled-action" disabled>Read-only preview <span>↗</span></button></article>
        </div>
      </section>

      <section className="status-panel">
        <div><div className="eyebrow">WALLET STATUS</div><h3>{onTargetNetwork ? "GIWA Sepolia selected." : "Testnet data only."}</h3><p>{notice}</p></div>
        <div className="status-meta"><span><i className={onTargetNetwork ? "live-dot" : ""} /> {onTargetNetwork ? "CONNECTED" : "AWAITING NETWORK"}</span><a href="https://docs.ammora.org/" target="_blank" rel="noreferrer">Ammora docs ↗</a></div>
      </section>
      <footer><span>AMOR LAUNCHPAD</span><span>GIWA Sepolia · Read-only preview · <a href="https://docs.ammora.org/" target="_blank" rel="noreferrer">Ammora docs ↗</a></span></footer>
    </main>
  );
}
