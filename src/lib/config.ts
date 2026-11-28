/** Every address, chain id, endpoint and price the site uses, in one place. */
export const SITE_NAME = "IMD PICKS";
export const SITE_URL = "https://imd-picks.imd.site/";
export const CHAIN_ID = 1;
export const CHAIN_HEX = "0x1";
export const CHAIN_NAME = "Ethereum";

export const RPCS = [
  "https://ethereum-rpc.publicnode.com",
  "https://eth.llamarpc.com",
  "https://cloudflare-eth.com",
];

/** IMD Intake, the Swarm's paid entrance (api.imd.fun/openapi.json). */
export const API = "https://api.imd.fun";
/** IMD Intake contract on Ethereum (verified on Sourcify); takes the signed on-chain quote. */
export const INTAKE = "0xa43e6f75ee006411f79ac1c84120606c2330de82";

/** Price split, in IMD wei. 0.50 Swarm + 0.25 burn + 0.25 developer = exactly 1 IMD. */
export const WEI = 10n ** 18n;
export const PRICE_TOTAL = WEI;
export const SWARM_SHARE = WEI / 2n;
export const BURN_SHARE = WEI / 4n;
export const DEV_SHARE = WEI / 4n;
export const DEV_WALLET = "0x83027AD9d0D5374335086c539dADD1db983441B0";
/** IMD has no burn() function, so the burn share goes to the conventional unspendable burn address. */
export const BURN_ADDRESS = "0x000000000000000000000000000000000000dEaD";
/** Fee transfers carry this tag and the Swarm job id after the ERC-20 arguments, so the record can find them on chain. */
export const TAG = "IMDPICKS:";
/** First block of this version; the public record scans IMD transfers from here. */
export const RECORD_FROM_BLOCK = 26510000n;

export const MAX_GAMES = 14;
/** A game must start at least this long after it is added, so the Swarm has time to research it. */
export const MIN_LEAD_MS = 3 * 3600_000;

export type Token = { symbol: string; name: string; address: string; decimals: number; native?: boolean };
export const NATIVE = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
/** Ethereum mainnet contracts, checked against each issuer's published address. */
export const TOKENS: Token[] = [
  { symbol: "ETH", name: "Ether", address: NATIVE, decimals: 18, native: true },
  { symbol: "IMD", name: "IMD", address: "0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7", decimals: 18 },
  { symbol: "USDC", name: "USD Coin", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
  { symbol: "USDT", name: "Tether USD", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
  { symbol: "WETH", name: "Wrapped Ether", address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", decimals: 18 },
];
export const IMD = TOKENS[1];
export const WETH = TOKENS[4];
export const tokenBy = (s: string) => TOKENS.find((t) => t.symbol === s)!;

/** Routers the swap page will send to. A quote naming any other contract is refused. */
export const ROUTERS: Record<string, { name: string; router: string; site: string }> = {
  kyber: { name: "KyberSwap", router: "0x6131B5fae19EA4f9D964eAc0408E4408b66337b5", site: "https://kyberswap.com" },
  paraswap: { name: "Velora (ParaSwap)", router: "0x6A000F20005980200259B80c5102003040001068", site: "https://velora.xyz" },
};
export const KYBER_API = "https://aggregator-api.kyberswap.com/ethereum/api/v1";
export const PARASWAP_API = "https://api.paraswap.io";

export const ESPN = "https://site.api.espn.com/apis/site/v2/sports";
export type League = { id: number; sport: string; name: string; path: string; teams: boolean };
export const LEAGUES: League[] = [
  { id: 0, sport: "UFC", name: "UFC", path: "mma/ufc", teams: false },
  { id: 1, sport: "NHL", name: "NHL", path: "hockey/nhl", teams: true },
  { id: 2, sport: "NFL", name: "NFL", path: "football/nfl", teams: true },
  { id: 3, sport: "NBA", name: "NBA", path: "basketball/nba", teams: true },
  { id: 4, sport: "MLB", name: "MLB", path: "baseball/mlb", teams: true },
  { id: 5, sport: "Soccer", name: "Premier League", path: "soccer/eng.1", teams: true },
  { id: 6, sport: "Soccer", name: "LaLiga", path: "soccer/esp.1", teams: true },
  { id: 7, sport: "Soccer", name: "UEFA Champions League", path: "soccer/uefa.champions", teams: true },
  { id: 8, sport: "Soccer", name: "MLS", path: "soccer/usa.1", teams: true },
  { id: 9, sport: "Tennis", name: "ATP tennis", path: "tennis/atp", teams: false },
  { id: 10, sport: "Tennis", name: "WTA tennis", path: "tennis/wta", teams: false },
];
export const SPORTS = ["UFC", "NHL", "NFL", "NBA", "MLB", "Soccer", "Tennis"];
export const ETHERSCAN = "https://etherscan.io";
export const EXPLORER_JOBS = "https://explorer.imd.fun/jobs/";
