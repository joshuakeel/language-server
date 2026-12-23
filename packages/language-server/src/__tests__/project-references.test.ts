import assert from "node:assert/strict";

import { Project } from "@marko/language-tools";
import fs from "fs";
import os from "os";
import path from "path";
import { URI } from "vscode-uri";

import { documents } from "../service";
import ScriptPlugin, { getTSProject } from "../service/script";

Project.setDefaultTypePaths({
  internalTypesFile:
    require.resolve("@marko/language-tools/marko.internal.d.ts"),
  markoTypesFile: require.resolve("marko/index.d.ts"),
});

const compilerOptions = {
  module: "ESNext",
  moduleResolution: "bundler",
  noEmit: true,
  outDir: "dist",
  strict: true,
  target: "ESNext",
};
const greeting = `export interface Input {
  name: string;
}

<p>Hello \${input.nmae}</p>
`;

describe("a tsconfig with project references", () => {
  it("skips references that are missing, broken or circular", async () => {
    const dir = createProject({
      "tsconfig.json": {
        files: [],
        references: [
          { path: "./missing.json" },
          { path: "./broken" },
          {},
          { path: "./tsconfig.app.json" },
        ],
      },
      "broken/tsconfig.json": "{ not json",
      "tsconfig.app.json": {
        include: ["src/**/*"],
        compilerOptions,
        references: [{ path: "./tsconfig.json" }],
      },
      "src/greeting.marko": greeting,
    });

    const codes = await check(dir, "src/greeting.marko");
    assert.deepEqual(codes, [2339]);
  });

  it("sees a config that changed and a file that was added", async () => {
    const dir = createProject({
      "tsconfig.json": { files: [] },
      "tsconfig.app.json": { include: ["src/**/*"], compilerOptions },
      "src/greeting.marko": greeting,
    });
    const file = path.join(dir, "src/greeting.marko");
    const added = path.join(dir, "src/added.marko");
    const root = getTSProject(file);
    assert.equal(getTSProject(file), root);

    fs.writeFileSync(
      path.join(dir, "tsconfig.json"),
      JSON.stringify({
        files: [],
        references: [{ path: "./tsconfig.app.json" }],
      }),
    );
    // As the server does when told of either change.
    Project.clearCaches();
    const app = getTSProject(file);
    assert.equal(app.service.getProgram()!.getCompilerOptions().strict, true);
    assert.equal(getTSProject(file), app);
    assert.notEqual(getTSProject(added), app);

    fs.writeFileSync(added, greeting);
    Project.clearCaches();
    assert.equal(getTSProject(added), getTSProject(file));
  });
});

/** The codes of a template's diagnostics. */
async function check(dir: string, file: string) {
  const filename = path.join(dir, file);
  const uri = URI.file(filename).toString();
  const text = fs.readFileSync(filename, "utf-8");
  const textDocument = { uri, languageId: "marko", version: 1, text };
  documents.doOpen({ textDocument });
  try {
    const diagnostics = await ScriptPlugin.doValidate!(documents.get(uri)!);
    return diagnostics?.map(({ code }) => code);
  } finally {
    documents.doClose({ textDocument });
  }
}

function createProject(files: Record<string, unknown>) {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "marko-project-references-")),
  );
  after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // Marko and TypeScript are resolved from the project.
  fs.symlinkSync(
    path.join(__dirname, "../../node_modules"),
    path.join(dir, "node_modules"),
    "junction",
  );
  for (const [file, content] of Object.entries(files)) {
    const filename = path.join(dir, file);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(
      filename,
      typeof content === "string" ? content : JSON.stringify(content),
    );
  }
  return dir;
}
