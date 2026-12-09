import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import solc from "solc";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function compileContract() {
  const sourcePath = path.join(root, "contracts", "TrustPay.sol");
  const source = fs.readFileSync(sourcePath, "utf8");
  const input = {
    language: "Solidity",
    sources: { "TrustPay.sol": { content: source } },
    settings: {
      evmVersion: "shanghai",
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { "*": { "*": ["abi", "evm.bytecode", "evm.deployedBytecode"] } },
    },
  };

  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = (output.errors ?? []).filter((entry) => entry.severity === "error");
  for (const entry of output.errors ?? []) {
    if (entry.severity === "warning") console.warn(entry.formattedMessage);
  }
  if (errors.length > 0) {
    throw new Error(errors.map((entry) => entry.formattedMessage).join("\n"));
  }

  const contract = output.contracts["TrustPay.sol"].TrustPay;
  const artifactPath = path.join(root, "artifacts", "contracts", "TrustPay.sol", "TrustPay.json");
  fs.mkdirSync(path.dirname(artifactPath), { recursive: true });
  fs.writeFileSync(artifactPath, `${JSON.stringify(contract, null, 2)}\n`);
  return contract;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const contract = compileContract();
  console.log(`Compiled TrustPay with solc ${solc.version()}`);
  console.log(`Wrote ABI and bytecode to artifacts/contracts/TrustPay.sol/TrustPay.json (${contract.abi.length} ABI entries)`);
}
