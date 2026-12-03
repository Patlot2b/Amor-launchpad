import { useEffect, useState } from "react";
import { useAppKit, useAppKitAccount, useAppKitNetwork, useAppKitProvider } from "@reown/appkit/react";
import { createWalletClient, custom, erc20Abi, formatEther, formatUnits, parseUnits } from "viem";
import { giwaSepolia, reownProjectId } from "./wallet";
import {
  AmmoraSwapClient,
  DammV2Client,
  assertAmmoraV4Config,
  planERC20Approvals,
  buildCreateAmmoraV4Launch,
  getAmmoraV4ConfigAtBlock,
  parseAmmoraV4LaunchCreatedReceipt,
  verifyAmmoraV4CoreAtBlock,
} from "@ammora-protocol/sdk";
import { deriveConfigFromTemplate } from "./lib/configPreview";
import {
  AMMORA_DEPLOYMENT,
  GIWA_SEPOLIA_CHAIN_ID,
  ammoraPublicClient,
  readRecentConfigs,
  type AmmoraConfigSnapshot,
} from "./lib/ammora";

type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
  isMetaMask?: boolean;
  isCoinbaseWallet?: boolean;
  isOKXWallet?: boolean;
  isRabby?: boolean;
  isTrust?: boolean;
  isBitKeep?: boolean;
  isBinance?: boolean;
  isPhantom?: boolean;
  providers?: EthereumProvider[];
};

type WalletWindow = Window & {
  ethereum?: EthereumProvider;
  okxwallet?: EthereumProvider;
  coinbaseWallet?: EthereumProvider;
  rabby?: EthereumProvider;
  trustwallet?: EthereumProvider;
  bitkeep?: { ethereum?: EthereumProvider };
  BinanceChain?: EthereumProvider;
  phantom?: { ethereum?: EthereumProvider };
}

type WalletState = { address: string; chainId: number } | null;

// Config approval is an explicit local wallet-policy decision tied to its immutable hash.

const shortAddress = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const shortHash = (value: string) => `${value.slice(0, 10)}…${value.slice(-8)}`;
const displayAmount = (value: bigint | number | string) => String(value);

// Validate the full immutable Config and curve together using Ammora's SDK.
// Do not hard-code Config IDs: templates are examples, not a permanent denylist.
const isInvalidLaunchConfig = (entry: AmmoraConfigSnapshot) => {
  try {
    assertAmmoraV4Config(entry.config, entry.segments);
    return false;
  } catch {
    return true;
  }
};

export default function App() {
  const { open } = useAppKit();
  const { address: appKitAddress, isConnected: appKitConnected } = useAppKitAccount();
  const { chainId: appKitChainId } = useAppKitNetwork();
  const { walletProvider } = useAppKitProvider("eip155");
  const [appKitProvider, setAppKitProvider] = useState<EthereumProvider | undefined>(undefined);
  const [eip6963Providers, setEip6963Providers] = useState<EthereumProvider[]>([]);
  const [wallet, setWallet] = useState<WalletState>(null);
  const [busy, setBusy] = useState(false);
  const [walletConnecting, setWalletConnecting] = useState(false);
  const [configs, setConfigs] = useState<AmmoraConfigSnapshot[]>([]);
  const [blockNumber, setBlockNumber] = useState("");
  const [nextConfigId, setNextConfigId] = useState("");
  const [configError, setConfigError] = useState("");
  const [notice, setNotice] = useState("Connect a wallet to view the GIWA Sepolia workspace.");
  const [selectedConfigId, setSelectedConfigId] = useState("");
  const [reviewedConfigHash, setReviewedConfigHash] = useState("");
  const [previewSaleSupply, setPreviewSaleSupply] = useState("100000000");
  const [previewQuoteThreshold, setPreviewQuoteThreshold] = useState("6");
  const [configPreview, setConfigPreview] = useState<any>(null);
  const [previewError, setPreviewError] = useState("");
  const [tokenName, setTokenName] = useState("");
  const [tokenSymbol, setTokenSymbol] = useState("");
  const [metadataURI, setMetadataURI] = useState("");
  const [launchHash, setLaunchHash] = useState("");
  const [createdToken, setCreatedToken] = useState("");
  const [createdCurve, setCreatedCurve] = useState("");
  const [swapModel, setSwapModel] = useState<"dbc" | "concentrated">("dbc");
  const [swapPool, setSwapPool] = useState("");
  const [swapTokenIn, setSwapTokenIn] = useState("");
  const [swapAmountIn, setSwapAmountIn] = useState("");
  const [preparedSwap, setPreparedSwap] = useState<any>(null);
  const [swapQuoteText, setSwapQuoteText] = useState("");
  const [liquidityPool, setLiquidityPool] = useState("");
  const [liquidityBaseAmount, setLiquidityBaseAmount] = useState("");
  const [liquidityQuoteAmount, setLiquidityQuoteAmount] = useState("");
  const [liquidityStatus, setLiquidityStatus] = useState("");

  async function loadConfigs() {
    setBusy(true);
    setConfigError("");
    try {
      const result = await readRecentConfigs(10);
      setConfigs(result.configs);
      setSelectedConfigId((current) => current && result.configs.some((entry) => entry.configId.toString() === current && entry.enabled && !isInvalidLaunchConfig(entry)) ? current : "");
      setBlockNumber(result.blockNumber.toString());
      setNextConfigId(result.nextConfigId.toString());
    } catch (error) {
      setConfigError(error instanceof Error ? error.message : "Could not read Ammora configs.");
    } finally {
      setBusy(false);
    }
  }

  async function previewConfig() {
    const template = configs.find((entry) => entry.configId.toString() === selectedConfigId);
    if (!template || !template.enabled || isInvalidLaunchConfig(template)) {
      setPreviewError("Select an enabled Config that passes Ammora SDK validation.");
      setConfigPreview(null);
      return;
    }
    if (!/^\\d+(\\.\\d+)?$/.test(previewSaleSupply) || !/^\\d+(\\.\\d+)?$/.test(previewQuoteThreshold)) {
      setPreviewError("Enter positive decimal amounts for sale supply and WETH threshold.");
      setConfigPreview(null);
      return;
    }
    setBusy(true);
    setPreviewError("");
    setConfigPreview(null);
    try {
      const quoteDecimals = await ammoraPublicClient.readContract({
        address: template.config.quoteToken,
        abi: erc20Abi,
        functionName: "decimals",
      });
      const quoteSymbol = await ammoraPublicClient.readContract({
        address: template.config.quoteToken,
        abi: erc20Abi,
        functionName: "symbol",
      });
      const saleSupplyRaw = parseUnits(previewSaleSupply, template.config.tokenDecimals);
      const quoteThresholdRaw = parseUnits(previewQuoteThreshold, Number(quoteDecimals));
      const result = deriveConfigFromTemplate(template, saleSupplyRaw, quoteThresholdRaw);
      setConfigPreview({
        ...result,
        quoteDecimals: Number(quoteDecimals),
        quoteSymbol,
        saleSupply: previewSaleSupply,
        quoteThreshold: previewQuoteThreshold,
        templateId: template.configId.toString(),
        templateHash: template.configHash,
        tokenDecimals: template.config.tokenDecimals,
        quoteToken: template.config.quoteToken,
      });
      setNotice("Read-only Config preview calculated and validated by Ammora SDK. No wallet request or transaction was made.");
    } catch (error) {
      setPreviewError(error instanceof Error ? error.message : "Could not calculate the Config preview.");
    } finally {
      setBusy(false);
    }
  }

  function getInjectedWallet(): EthereumProvider | undefined {
    const walletWindow = window as WalletWindow;
    const injected = walletWindow.ethereum;
    const candidates = [
      appKitProvider,
      ...eip6963Providers,
      ...(injected?.providers ?? []),
      walletWindow.okxwallet,
      walletWindow.coinbaseWallet,
      walletWindow.rabby,
      walletWindow.trustwallet,
      walletWindow.bitkeep?.ethereum,
      walletWindow.BinanceChain,
      walletWindow.phantom?.ethereum,
      injected,
    ].filter((provider): provider is EthereumProvider => Boolean(provider && typeof provider.request === "function"));
    return candidates.find((provider) => provider.isOKXWallet)
      ?? candidates.find((provider) => provider.isCoinbaseWallet)
      ?? candidates.find((provider) => provider.isRabby)
      ?? candidates.find((provider) => provider.isTrust)
      ?? candidates.find((provider) => provider.isMetaMask)
      ?? candidates[0];
  }

  function connectWallet() {
    if (!reownProjectId) {
      const provider = getInjectedWallet();
      if (!provider) {
        setNotice("WalletConnect setup is incomplete. Add VITE_REOWN_PROJECT_ID in Vercel, or open this page in a browser that injects an EIP-1193 wallet.");
        return;
      }
      setWalletConnecting(true);
      void provider.request({ method: "eth_requestAccounts" })
        .then(async (result) => {
          const accounts = result as string[];
          if (!accounts?.[0] || !/^0x[a-fA-F0-9]{40}$/.test(accounts[0])) {
            throw new Error("Wallet returned no valid account.");
          }
          const chainHex = await provider.request({ method: "eth_chainId" }) as string;
          const chainId = Number.parseInt(chainHex, 16);
          setWallet({ address: accounts[0], chainId });
          setNotice(chainId === GIWA_SEPOLIA_CHAIN_ID
            ? "Injected wallet connected to GIWA Sepolia. Add the Reown Project ID to enable WalletConnect."
            : `Wallet connected on chain ${chainId}. Switch to GIWA Sepolia before testnet transactions.`);
        })
        .catch((error) => setNotice(error instanceof Error ? error.message : "Injected wallet connection failed."))
        .finally(() => setWalletConnecting(false));
      return;
    }
    setNotice("Opening wallet selector. Choose an injected wallet or connect with WalletConnect.");
    void open({ view: "Connect" });
  }

  async function switchNetwork() {
    const provider = getInjectedWallet();
    if (!provider) {
      setNotice("Wallet provider not detected. Open this site in your wallet app's built-in browser.");
      return;
    }
    setWalletConnecting(true);
    try {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: "0x164ce",
          chainName: "GIWA Sepolia",
          nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: ["https://sepolia-rpc.giwa.io"],
          blockExplorerUrls: ["https://sepolia-explorer.giwa.io"],
        }],
      });
      const chainHex = await provider.request({ method: "eth_chainId" }) as string;
      setWallet((current) => current ? { ...current, chainId: Number.parseInt(chainHex, 16) } : current);
      setNotice("GIWA Sepolia selected. Review each transaction in your wallet before confirming.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not switch network.");
    } finally {
      setWalletConnecting(false);
    }
  }

  async function launchToken() {
    if (!wallet || !getInjectedWallet()) {
      setNotice("Connect a wallet before creating a token.");
      return;
    }
    if (wallet.chainId !== GIWA_SEPOLIA_CHAIN_ID) {
      setNotice("Switch your wallet to GIWA Sepolia before launching.");
      return;
    }
    const selected = configs.find((entry) => entry.configId.toString() === selectedConfigId);
    if (!selected || !selected.enabled || isInvalidLaunchConfig(selected) || reviewedConfigHash.toLowerCase() !== selected.configHash.toLowerCase()) {
      setNotice("Select an enabled Config and acknowledge its immutable Config hash and economic policy before launching.");
      return;
    }
    if (
      selected.config.tokenDecimals < 6 ||
      selected.config.tokenDecimals > 9 ||
      selected.config.totalSupply <= 0n ||
      selected.config.migrationBaseThreshold <= 0n ||
      selected.config.migrationQuoteThreshold <= 0n
    ) {
      setNotice("This Config has incomplete or invalid launch economics. Choose another Config; no transaction was sent.");
      return;
    }
    if (!tokenName.trim() || !/^[A-Za-z0-9]{2,12}$/.test(tokenSymbol.trim())) {
      setNotice("Enter a token name and a symbol of 2–12 letters or numbers.");
      return;
    }
    if (!/^(ipfs:\/\/|https:\/\/)/i.test(metadataURI.trim())) {
      setNotice("Metadata URI must start with ipfs:// or https://.");
      return;
    }

    setBusy(true);
    setLaunchHash("");
    setCreatedToken("");
    setCreatedCurve("");
    try {
      const snapshotBlock = await ammoraPublicClient.getBlockNumber();
      const contracts = AMMORA_DEPLOYMENT.contracts.launch;
      await verifyAmmoraV4CoreAtBlock(ammoraPublicClient as never, {
        configRegistry: contracts.configRegistry,
        launchFactory: contracts.factory,
        graduationAdapter: contracts.graduationAdapter,
        feePolicy: contracts.feePolicy,
      }, snapshotBlock);

      const configId = BigInt(selectedConfigId);
      const config = await getAmmoraV4ConfigAtBlock(
        ammoraPublicClient as never,
        contracts.configRegistry,
        configId,
        snapshotBlock,
      );
      if (!config.enabled) throw new Error("The selected Config is no longer enabled.");
      if (isInvalidLaunchConfig(config)) {
        throw new Error("The selected Config failed Ammora's full Config and curve validation.");
      }
      if (config.configHash.toLowerCase() !== reviewedConfigHash.toLowerCase()) {
        throw new Error("The Config changed since review. Refresh and review the new immutable Config hash.");
      }
      if (
        config.config.tokenDecimals < 6 ||
        config.config.tokenDecimals > 9 ||
        config.config.totalSupply <= 0n ||
        config.config.migrationBaseThreshold <= 0n ||
        config.config.migrationQuoteThreshold <= 0n
      ) {
        throw new Error("The selected Config has incomplete or unsupported launch economics.");
      }
      const transaction = buildCreateAmmoraV4Launch({
        name: tokenName.trim(),
        symbol: tokenSymbol.trim(),
        metadataURI: metadataURI.trim(),
        creatorMetadataURI: metadataURI.trim(),
        tokenDecimals: config.config.tokenDecimals,
      }, configId, config.config.poolCreationFee);

      const walletClient = createWalletClient({
        account: wallet.address as `0x${string}`,
        chain: giwaSepolia,
        transport: custom(getInjectedWallet() as never),
      });
      const request = {
        account: wallet.address as `0x${string}`,
        to: contracts.factory,
        ...transaction,
      };
      setNotice("Checking the launch transaction against GIWA Sepolia before opening your wallet…");
      // Estimate first so contract reverts or invalid calldata are caught before
      // asking the user to approve a transaction in their wallet.
      await ammoraPublicClient.estimateGas(request as never);
      const hash = await walletClient.sendTransaction(request as never);
      setLaunchHash(hash);
      setNotice("Transaction submitted. Waiting for the GIWA Sepolia receipt…");

      const receipt = await ammoraPublicClient.waitForTransactionReceipt({ hash, confirmations: 13, retryCount: 0, timeout: 180_000, pollingInterval: 6_000 });
      if (receipt.status !== "success") {
        throw new Error("The launch transaction reverted. Review the receipt in GIWA Explorer; no token was created.");
      }
      const canonicalBlock = await ammoraPublicClient.getBlock({ blockNumber: receipt.blockNumber });
      if (canonicalBlock.hash !== receipt.blockHash) throw new Error("Launch receipt is not canonical. Reconcile the existing transaction; do not resend.");
      const created = parseAmmoraV4LaunchCreatedReceipt(receipt as never, contracts.factory);
      if (created.configId !== configId || created.configHash !== config.configHash) {
        throw new Error("Receipt Config does not match the selected Config. Check the transaction in the explorer.");
      }
      setCreatedToken(created.token);
      setCreatedCurve(created.curve);
      setNotice("Token launch confirmed on GIWA Sepolia.");
      await loadConfigs();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Token launch failed or could not be confirmed.");
    } finally {
      setBusy(false);
    }
  }

  function walletClientForConnectedAccount() {
    if (!wallet || !getInjectedWallet() || wallet.chainId !== GIWA_SEPOLIA_CHAIN_ID) {
      throw new Error("Connect a wallet on GIWA Sepolia first.");
    }
    return createWalletClient({
      account: wallet.address as `0x${string}`,
      chain: giwaSepolia,
      transport: custom(getInjectedWallet() as never),
    });
  }

  async function quoteSwap() {
    if (!wallet) { setNotice("Connect a wallet before preparing a swap."); return; }
    if (wallet.chainId !== GIWA_SEPOLIA_CHAIN_ID) { setNotice("Switch to GIWA Sepolia before preparing a swap."); return; }
    if (!/^0x[a-fA-F0-9]{40}$/.test(swapPool) || !/^0x[a-fA-F0-9]{40}$/.test(swapTokenIn)) {
      setNotice("Enter a valid curve/pool address and input-token address.");
      return;
    }
    if (!/^\\d+(\\.\\d+)?$/.test(swapAmountIn) || Number(swapAmountIn) <= 0) {
      setNotice("Enter a positive input amount.");
      return;
    }
    setBusy(true);
    setPreparedSwap(null);
    setSwapQuoteText("");
    try {
      const swaps = await AmmoraSwapClient.create(ammoraPublicClient as never, {
        deploymentCatalog: { [GIWA_SEPOLIA_CHAIN_ID]: AMMORA_DEPLOYMENT },
      });
      const decimals = await ammoraPublicClient.readContract({
        address: swapTokenIn as `0x${string}`, abi: erc20Abi, functionName: "decimals",
      });
      const symbol = await ammoraPublicClient.readContract({
        address: swapTokenIn as `0x${string}`, abi: erc20Abi, functionName: "symbol",
      });
      const amountIn = parseUnits(swapAmountIn, Number(decimals));
      if (amountIn <= 0n) throw new Error("Input amount must be positive.");
      const prepared = await swaps.prepareExactIn({
        model: swapModel,
        pool: swapPool as `0x${string}`,
        tokenIn: swapTokenIn as `0x${string}`,
        inputAsset: "erc20",
        amountIn,
        payer: wallet.address as `0x${string}`,
        recipient: wallet.address as `0x${string}`,
        slippageBps: 100,
        executionMode: "direct-wallet",
      });
      const outputDecimals = await ammoraPublicClient.readContract({
        address: prepared.quote.tokenOut, abi: erc20Abi, functionName: "decimals",
      });
      const outputSymbol = await ammoraPublicClient.readContract({
        address: prepared.quote.tokenOut, abi: erc20Abi, functionName: "symbol",
      });
      setPreparedSwap(prepared);
      setSwapQuoteText(`Pay ${formatUnits(amountIn, Number(decimals))} ${symbol}; expected ${formatUnits(prepared.quote.expectedAmountOut, Number(outputDecimals))} ${outputSymbol}; minimum ${formatUnits(prepared.quote.minimumAmountOut, Number(outputDecimals))} ${outputSymbol}. Quote block ${prepared.quote.quoteBlockNumber}. Slippage limit 1%.`);
      setNotice("Swap quote prepared. Review the input, output minimum and token approval before confirming.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not prepare swap quote.");
    } finally {
      setBusy(false);
    }
  }

  async function executeSwap() {
    if (!preparedSwap) return;
    setBusy(true);
    try {
      const result = await preparedSwap.execute(walletClientForConnectedAccount(), {
        onStatus: (status: unknown) => setNotice(`Swap: ${String(status)}`),
      });
      setNotice(`Swap confirmed: ${result.hash}. Received ${result.amountReceived === null ? "not independently reconciled" : String(result.amountReceived) + " raw units"}.`);
      setPreparedSwap(null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Swap did not complete.");
    } finally {
      setBusy(false);
    }
  }

  async function createLiquidityPosition() {
    if (!wallet) { setNotice("Connect a wallet before adding liquidity."); return; }
    if (wallet.chainId !== GIWA_SEPOLIA_CHAIN_ID) { setNotice("Switch to GIWA Sepolia before adding liquidity."); return; }
    if (!/^0x[a-fA-F0-9]{40}$/.test(liquidityPool)) {
      setNotice("Enter the canonical concentrated ARL pool address after graduation.");
      return;
    }
    if (!/^\\d+(\\.\\d+)?$/.test(liquidityBaseAmount) || !/^\\d+(\\.\\d+)?$/.test(liquidityQuoteAmount)
      || Number(liquidityBaseAmount) <= 0 || Number(liquidityQuoteAmount) <= 0) {
      setNotice("Enter positive maximum amounts for both pool assets.");
      return;
    }
    setBusy(true);
    setLiquidityStatus("Reading pool and preparing a new unlocked LP position…");
    try {
      const contracts = AMMORA_DEPLOYMENT.contracts.launch;
      const sdk = new DammV2Client(
        ammoraPublicClient as never,
        liquidityPool as `0x${string}`,
        "concentrated",
        contracts.concentratedFactory,
        contracts.concentratedPositionManager,
      );
      const state = await sdk.getPoolState();
      const [baseDecimals, quoteDecimals] = await Promise.all([
        ammoraPublicClient.readContract({ address: state.baseToken, abi: erc20Abi, functionName: "decimals" }),
        ammoraPublicClient.readContract({ address: state.quoteToken, abi: erc20Abi, functionName: "decimals" }),
      ]);
      const maximumBaseAmount = parseUnits(liquidityBaseAmount, Number(baseDecimals));
      const maximumQuoteAmount = parseUnits(liquidityQuoteAmount, Number(quoteDecimals));
      const plan = await sdk.planCreateAndAddManagedConcentratedPosition({
        maximumBaseAmount,
        maximumQuoteAmount,
        slippageBps: 100,
        recipient: wallet.address as `0x${string}`,
        deadline: BigInt(Math.floor(Date.now() / 1000) + 600),
      });
      setLiquidityStatus("Checking exact token approvals…");
      const approvals = await planERC20Approvals(
        ammoraPublicClient as never,
        wallet.address as `0x${string}`,
        plan.approvalRequirements,
      );
      const client = walletClientForConnectedAccount();
      const submit = async (tx: { to: `0x${string}`; data: `0x${string}`; value?: bigint }) => {
        await ammoraPublicClient.call({ account: wallet.address as `0x${string}`, ...tx });
        const hash = await client.sendTransaction({
          account: wallet.address as `0x${string}`,
          chain: giwaSepolia,
          to: tx.to,
          data: tx.data,
          ...(tx.value === undefined ? {} : { value: tx.value }),
        });
        setLiquidityStatus(`Transaction submitted: ${hash}. Waiting for confirmation…`);
        const receipt = await ammoraPublicClient.waitForTransactionReceipt({
          hash, confirmations: 13, retryCount: 0, timeout: 180_000, pollingInterval: 6_000,
        });
        if (receipt.status !== "success") throw new Error(`Transaction reverted: ${hash}`);
        const block = await ammoraPublicClient.getBlock({ blockNumber: receipt.blockNumber });
        if (block.hash !== receipt.blockHash) throw new Error("Noncanonical transaction receipt. Reconcile before retrying.");
        return { hash, receipt };
      };
      for (const approval of approvals) {
        let lastApprovalBlock: bigint | undefined;
        for (const tx of approval.transactions) {
          setLiquidityStatus(`Approving exact amount for ${approval.requirement.token}…`);
          const result = await submit(tx);
          lastApprovalBlock = result.receipt.blockNumber;
        }
        if (approval.requirement.amount > 0n && approval.transactions.length > 0) {
          const allowance = await ammoraPublicClient.readContract({
            address: approval.requirement.token,
            abi: erc20Abi,
            functionName: "allowance",
            args: [wallet.address as `0x${string}`, approval.requirement.spender],
            blockNumber: lastApprovalBlock,
          });
          if (allowance < approval.requirement.amount) throw new Error("Receipt-block allowance is below the exact amount required.");
        }
      }
      setLiquidityStatus("Simulating and creating your new unlocked position…");
      const result = await submit(plan.transaction);
      setLiquidityStatus(`Liquidity position transaction confirmed: ${result.hash}. Use the wallet's position list to verify the new Manager NFT.`);
      setNotice("New concentrated liquidity position confirmed on GIWA Sepolia.");
    } catch (error) {
      setLiquidityStatus(error instanceof Error ? error.message : "Liquidity position creation failed.");
      setNotice("Liquidity action stopped. Review the error and any confirmed transaction receipts before retrying.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    setAppKitProvider(walletProvider as EthereumProvider | undefined);
  }, [walletProvider]);

  useEffect(() => {
    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent<{ provider?: EthereumProvider }>).detail;
      const provider = detail?.provider;
      if (provider && typeof provider.request === "function") {
        setEip6963Providers((current) => current.includes(provider) ? current : [...current, provider]);
      }
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, []);

  useEffect(() => {
    const chainId = Number(appKitChainId);
    if (appKitConnected && appKitAddress && Number.isFinite(chainId)) {
      setWallet({ address: appKitAddress, chainId });
      setNotice(chainId === GIWA_SEPOLIA_CHAIN_ID
        ? "Wallet connected to GIWA Sepolia."
        : `Wallet connected on chain ${chainId}. Switch to GIWA Sepolia before testnet transactions.`);
    } else {
      setWallet(null);
    }
  }, [appKitConnected, appKitAddress, appKitChainId]);

  useEffect(() => {
    const provider = getInjectedWallet();
    if (!provider) return;
    const updateAccounts = (...args: unknown[]) => {
      const accounts = args[0] as string[];
      setWallet((current) => accounts?.[0]
        ? { address: accounts[0], chainId: current?.chainId ?? 0 }
        : null);
    };
    const updateChain = (...args: unknown[]) => {
      const chain = args[0] as string;
      const chainId = Number.parseInt(chain, 16);
      setWallet((current) => current ? { ...current, chainId } : current);
    };
    // Restore an already-approved connection without opening a permission prompt.
    void provider.request({ method: "eth_accounts" })
      .then(async (accounts) => {
        const list = accounts as string[];
        if (list?.[0]) {
          const chain = await provider.request({ method: "eth_chainId" }) as string;
          setWallet({ address: list[0], chainId: Number.parseInt(chain, 16) });
        }
      })
      .catch(() => undefined);
    provider.on?.("accountsChanged", updateAccounts);
    provider.on?.("chainChanged", updateChain);
    return () => {
      provider.removeListener?.("accountsChanged", updateAccounts);
      provider.removeListener?.("chainChanged", updateChain);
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
          <button type="button" className="wallet-button" onClick={() => void connectWallet()} disabled={walletConnecting}>
            {walletConnecting ? "Connecting…" : wallet ? shortAddress(wallet.address) : "Connect wallet"}
          </button>
        </div>
      </header>
      <div className="wallet-feedback" role="status" aria-live="polite">{notice}</div>

      <section className="hero">
        <div className="eyebrow"><span className="eyebrow-line" /> TESTNET WORKSPACE</div>
        <h1>Ideas deserve<br /><em>a launch.</em></h1>
        <p className="hero-copy">Explore Ammora launch configurations and create tokens on GIWA Sepolia. A connected wallet is required to submit a launch transaction.</p>
        <div className="hero-actions">
          <button type="button" className="primary-button" onClick={() => void (wallet ? switchNetwork() : connectWallet())}>
            {wallet ? (onTargetNetwork ? "Network connected" : "Switch to GIWA Sepolia") : "Connect wallet"} <span>↗</span>
          </button>
          <a className="text-link" href="https://sepolia-explorer.giwa.io" target="_blank" rel="noreferrer">Explore GIWA <span>↗</span></a>
        </div>
        <div className="hero-art" aria-hidden="true"><div className="orb orb-one" /><div className="orb orb-two" /><div className="orb-core">a<span>✳</span></div><div className="orbit orbit-one" /><div className="orbit orbit-two" /></div>
      </section>

      <section className="workspace">
        <div className="section-heading">
          <div><div className="eyebrow">AMOR LAUNCHPAD · GIWA SEPOLIA</div><h2>Your launch <em>workspace.</em></h2></div>
          <button className="wallet-button" onClick={() => void loadConfigs()} disabled={busy}>{busy ? "Reading…" : "Refresh data ↻"}</button>
        </div>
        <div className="status-panel">
          <div><div className="eyebrow">ON-CHAIN CONFIG STATUS</div><h3>{configError ? "Could not load configurations" : configs.length ? "Connected to Ammora registry" : "Loading registry data"}</h3>
            <p>{configError || (blockNumber ? `Snapshot block ${blockNumber} · Next Config ID ${nextConfigId} · Latest ${configs.length} entries` : "Reading the GIWA Sepolia registry at a fixed block.")}</p></div>
          <div className="status-meta"><span><i className={configError ? "" : "live-dot"} /> {configError ? "READ ERROR" : "RPC CONNECTED"}</span><a href="https://sepolia-explorer.giwa.io" target="_blank" rel="noreferrer">GIWA Explorer ↗</a></div>
        </div>
        <div className="feature-grid">
          <article className="feature-card launch-card"><div className="card-top"><span className="card-icon">✳</span><span className="card-index">01 / CREATE</span></div><h3>Launch a token</h3><p>Create a new token and its pre-graduation ALC curve using an enabled on-chain Config. The connected wallet will pay the configured creation fee and network gas.</p>
            <div className="launch-fields">
              <label>Enabled Config<select value={selectedConfigId} onChange={(event) => setSelectedConfigId(event.target.value)} disabled={busy}>
                <option value="">Choose a Config to review</option>
                {configs.filter((entry) => entry.enabled && !isInvalidLaunchConfig(entry)).map((entry) => <option key={entry.configId.toString()} value={entry.configId.toString()}>Config #{entry.configId.toString()} · {entry.config.tokenDecimals} decimals</option>)}
              </select></label>
              <small>Configured creation fee: {selectedConfigId && configs.find((entry) => entry.configId.toString() === selectedConfigId) ? formatEther(configs.find((entry) => entry.configId.toString() === selectedConfigId)!.config.poolCreationFee) + " ETH" : "Select an enabled Config."}</small>
              {configs.filter((entry) => entry.enabled && !isInvalidLaunchConfig(entry)).length === 0 && <small className="config-warning">No independently eligible Config is available in the current registry snapshot. Existing non-zero base-threshold examples are blocked; a zero threshold is necessary but not sufficient for graduation readiness.</small>}
              {selectedConfigId && (() => {
                const entry = configs.find((item) => item.configId.toString() === selectedConfigId);
                if (!entry) return null;
                return <div className="config-review-panel">
                  <strong>Config #{entry.configId.toString()} · Immutable policy</strong>
                  <small>Hash: {entry.configHash}</small>
                  <small>Owner: {entry.identity.owner}</small>
                  <small>Fee claimer: {entry.identity.feeClaimer}</small>
                  <small>Quote token: {entry.config.quoteToken}</small>
                  <small>Creation fee: {formatEther(entry.config.poolCreationFee)} ETH · Cliff fee: {entry.config.cliffFeeBps} bps</small>
                  <small>Creator share: {entry.config.creatorShareOfNonProtocolBps} bps · Migration mode: {entry.config.migrationMode}</small>
                  <small>Migration base threshold: {displayAmount(entry.config.migrationBaseThreshold)} · Quote threshold: {displayAmount(entry.config.migrationQuoteThreshold)}</small>
                  <small>Total supply: {displayAmount(entry.config.totalSupply)} · Decimals: {entry.config.tokenDecimals}</small>
                  <small>Partner recipient: {entry.config.partnerRecipient} · Leftover receiver: {entry.config.leftoverReceiver}</small>
                  <small>LP partner: {entry.config.liquidityDistribution.partner} · Partner locked: {entry.config.liquidityDistribution.partnerPermanentLockedBps} bps · Creator locked: {entry.config.liquidityDistribution.creatorPermanentLockedBps} bps</small>
                  <label className="review-check"><input type="checkbox" checked={reviewedConfigHash.toLowerCase() === entry.configHash.toLowerCase()} onChange={(event) => setReviewedConfigHash(event.target.checked ? entry.configHash : "")} disabled={busy || !entry.enabled} /> I reviewed this Config's immutable economics, recipients, vesting, LP allocation and graduation thresholds.</label>
                </div>;
              })()}
              <div className="config-review-panel">
                <strong>AMOR Config Preview · Read only</strong>
                <small>Uses the selected on-chain template and Ammora's native curve helper. No wallet signature or transaction.</small>
                <label>Sale supply ({selectedConfigId ? configs.find((entry) => entry.configId.toString() === selectedConfigId)?.config.tokenDecimals : "token"} decimals)<input value={previewSaleSupply} onChange={(event) => { setPreviewSaleSupply(event.target.value); setConfigPreview(null); }} placeholder="100000000" disabled={busy} /></label>
                <label>Graduation quote threshold (quote-token units)<input value={previewQuoteThreshold} onChange={(event) => { setPreviewQuoteThreshold(event.target.value); setConfigPreview(null); }} placeholder="6" disabled={busy} /></label>
                <button className="launch-action" onClick={() => void previewConfig()} disabled={busy || !selectedConfigId}>Calculate native curve preview</button>
                {previewError && <small className="config-warning">{previewError}</small>}
                {configPreview && <div className="preview-results">
                  <strong>SDK validation passed · Template #{configPreview.templateId}</strong>
                  <small>Template hash: {configPreview.templateHash}</small>
                  <small>Sale allocation: {formatUnits(configPreview.economics.saleAllocationRaw, configPreview.tokenDecimals)} AMOR</small>
                  <small>Calculated migration base reserve: {formatUnits(configPreview.economics.grossMigrationBaseRaw, configPreview.tokenDecimals)} AMOR</small>
                  <small>Calculated migration quote used: {formatUnits(configPreview.economics.grossMigrationQuoteRaw, configPreview.quoteDecimals)} {configPreview.quoteSymbol}</small>
                  <small>Migration quote fee: {formatUnits(configPreview.economics.migrationQuoteFeeRaw, configPreview.quoteDecimals)} {configPreview.quoteSymbol}</small>
                  <small>Quote surplus to protocol: {formatUnits(configPreview.economics.quoteSurplusToProtocolRaw, configPreview.quoteDecimals)} {configPreview.quoteSymbol}</small>
                  <small>Template vesting reserve: {formatUnits(configPreview.economics.lockedBaseRaw, configPreview.tokenDecimals)} AMOR</small>
                  <small>SDK-derived total supply: {formatUnits(configPreview.economics.totalSupplyRaw, configPreview.tokenDecimals)} AMOR</small>
                  <small>Requested total supply: 1,000,000,000 AMOR · Difference: {formatUnits(configPreview.economics.totalSupplyRaw - parseUnits("1000000000", configPreview.tokenDecimals), configPreview.tokenDecimals)} AMOR</small>
                  <small>Opening / graduation USD market caps are not validated: this preview uses the native curve and does not use a USD oracle.</small>
                  <small>LP lock, team allocation, and the proposed 300M/500M buckets are inherited from template policy or require a separately reviewed allocation design; this helper does not guarantee those figures.</small>
                </div>}
              </div>
              <label>Token name<input value={tokenName} onChange={(event) => setTokenName(event.target.value)} placeholder="Example Token" maxLength={64} disabled={busy} /></label>
              <label>Token symbol<input value={tokenSymbol} onChange={(event) => setTokenSymbol(event.target.value.toUpperCase())} placeholder="EXM" maxLength={12} disabled={busy} /></label>
              <label>Metadata URI<input value={metadataURI} onChange={(event) => setMetadataURI(event.target.value)} placeholder="ipfs://… or https://…" disabled={busy} /></label>
              <button className="launch-action" onClick={() => void launchToken()} disabled={busy || !wallet || !onTargetNetwork || !selectedConfigId || !configs.some((entry) => entry.configId.toString() === selectedConfigId && entry.enabled && !isInvalidLaunchConfig(entry) && reviewedConfigHash.toLowerCase() === entry.configHash.toLowerCase())}>{busy ? "Processing…" : "Review & launch in wallet"} <span>↗</span></button>
              {(!wallet || !onTargetNetwork) && <small>Connect wallet and select GIWA Sepolia to enable launch.</small>}
              {launchHash && <small>Transaction: <a href={`https://sepolia-explorer.giwa.io/tx/${launchHash}`} target="_blank" rel="noreferrer">{shortHash(launchHash)} ↗</a></small>}
              {createdToken && <small>Token: <a href={`https://sepolia-explorer.giwa.io/address/${createdToken}`} target="_blank" rel="noreferrer">{shortAddress(createdToken)} ↗</a></small>}
              {createdCurve && <small>ALC curve: <a href={`https://sepolia-explorer.giwa.io/address/${createdCurve}`} target="_blank" rel="noreferrer">{shortAddress(createdCurve)} ↗</a></small>}
            </div>
          </article>
          <article className="feature-card"><div className="card-top"><span className="card-icon">↗</span><span className="card-index">02 / TRADE</span></div><h3>Swap</h3><p>Quote and trade a token on its ALC curve before graduation or its canonical concentrated ARL pool after graduation. Exact approval and wallet confirmation are required.</p>
            <div className="launch-fields">
              <label>Market stage<select value={swapModel} onChange={(event) => { setSwapModel(event.target.value as "dbc" | "concentrated"); setPreparedSwap(null); }} disabled={busy}><option value="dbc">Pre-graduation · ALC curve</option><option value="concentrated">Post-graduation · ARL concentrated</option></select></label>
              <label>Curve / canonical pool<input value={swapPool} onChange={(event) => { setSwapPool(event.target.value); setPreparedSwap(null); }} placeholder="0x…" disabled={busy} /></label>
              <label>Input token address<input value={swapTokenIn} onChange={(event) => { setSwapTokenIn(event.target.value); setPreparedSwap(null); }} placeholder="0x…" disabled={busy} /></label>
              <label>Amount in (human units)<input value={swapAmountIn} onChange={(event) => { setSwapAmountIn(event.target.value); setPreparedSwap(null); }} placeholder="0.01" disabled={busy} /></label>
              <button className="launch-action" onClick={() => void quoteSwap()} disabled={busy || !wallet || !onTargetNetwork}>Prepare swap quote ↗</button>
              {swapQuoteText && <small>{swapQuoteText}</small>}
              {preparedSwap && <button className="launch-action" onClick={() => void executeSwap()} disabled={busy}>Confirm swap in wallet ↗</button>}
            </div>
          </article>
          <article className="feature-card"><div className="card-top"><span className="card-icon">◈</span><span className="card-index">03 / LIQUIDITY</span></div><h3>Liquidity</h3><p>Create a new unlocked concentrated LP position for a graduated ARL pool. This does not alter or unlock the initial locked migration positions.</p>
            <div className="launch-fields">
              <label>Canonical concentrated ARL pool<input value={liquidityPool} onChange={(event) => setLiquidityPool(event.target.value)} placeholder="0x…" disabled={busy} /></label>
              <label>Maximum base amount<input value={liquidityBaseAmount} onChange={(event) => setLiquidityBaseAmount(event.target.value)} placeholder="0.0" disabled={busy} /></label>
              <label>Maximum quote amount<input value={liquidityQuoteAmount} onChange={(event) => setLiquidityQuoteAmount(event.target.value)} placeholder="0.0" disabled={busy} /></label>
              <button className="launch-action" onClick={() => void createLiquidityPosition()} disabled={busy || !wallet || !onTargetNetwork}>Review & create LP position ↗</button>
              {liquidityStatus && <small>{liquidityStatus}</small>}
            </div>
          </article>
        </div>
      </section>

      <section className="status-panel">
        <div><div className="eyebrow">WALLET STATUS</div><h3>{onTargetNetwork ? "GIWA Sepolia selected." : "Testnet data only."}</h3><p>{notice}</p></div>
        <div className="status-meta"><span><i className={onTargetNetwork ? "live-dot" : ""} /> {onTargetNetwork ? "CONNECTED" : "AWAITING NETWORK"}</span><a href="https://docs.ammora.org/" target="_blank" rel="noreferrer">Ammora docs ↗</a></div>
      </section>
      <footer><span>AMOR LAUNCHPAD</span><span>GIWA Sepolia · Token launch · <a href="https://docs.ammora.org/" target="_blank" rel="noreferrer">Ammora docs ↗</a></span></footer>
    </main>
  );
}