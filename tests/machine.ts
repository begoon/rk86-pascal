// Bare 8080 with the monitor calls trapped: a keyboard queue and a text
// output. The CPU and the monitor ROM are in rk86/.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { I8080 } from "./rk86/i8080.ts";

const MONITOR = join(import.meta.dir, "rk86/mon32.bin");
const COMPILER = 0x0800;

export type Layout = {
  size: number; // bytes of the program, write-protected
  text: number; // text_start
  programStart: number; // address of the program_start cell
  codeAddress: number; // address of the code_addr cell
};

export const LAYOUT: Layout = {
  size: 0x3fff,
  text: 0x4200,
  programStart: 0x410b,
  codeAddress: 0x410f,
};

export class Machine {
  memory = new Uint8Array(0x10000);
  output = "";
  instructions = 0;
  code = new Uint8Array(0); // what the compiler produced, before it runs
  private keys: number[] = [];
  private cpu: I8080;

  constructor(
    image: Uint8Array,
    private entry = COMPILER,
    private layout = LAYOUT,
  ) {
    const memory = this.memory;
    memory.set(readFileSync(MONITOR).subarray(0, 2048), 0xf800);
    memory.set(image, 0);
    this.cpu = new I8080({
      memory: {
        read: (address: number) => memory[address & 0xffff],
        write: (address: number, value: number) => {
          address &= 0xffff;
          if (address < layout.size)
            throw new Error(`write to ${address.toString(16)}`);
          if (address < 0xe000) memory[address] = value;
        },
      },
      io: { input: () => 0xff, output: () => {}, interrupt: () => {} },
    } as unknown as ConstructorParameters<typeof I8080>[0]);
    this.start();
  }

  /** Enters the compiler with the editor's stack. */
  private start() {
    this.cpu.sp = 0x73ff;
    this.cpu.jump(this.entry);
    this.run();
  }

  private print(code: number) {
    if (code === 10) this.output += "\n";
    else if (code >= 32) this.output += String.fromCharCode(code & 127);
  }

  /** Runs until the program waits for a key. */
  private run() {
    const { cpu, memory } = this;
    const { programStart, codeAddress, text } = this.layout;
    const word = (at: number) => memory[at] | (memory[at + 1] << 8);
    let compiled = false;
    for (let count = 0; count < 3e8; count++) {
      if (!compiled && cpu.pc > text && cpu.pc === word(programStart)) {
        compiled = true;
        this.code = memory.slice(cpu.pc, word(codeAddress));
        this.instructions = 0;
      }
      switch (cpu.pc) {
        case 0xf803:
          if (!this.keys.length) return;
          cpu.set_a(this.keys.shift()!);
          break;
        case 0xf809:
          this.print(cpu.c());
          break;
        case 0xf812:
          cpu.set_a(this.keys.length ? 0xff : 0);
          break;
        case 0xf815:
          this.output += cpu.a().toString(16).toUpperCase().padStart(2, "0");
          break;
        case 0xf818:
          for (let address = cpu.hl(); memory[address]; address++)
            this.print(memory[address]);
          break;
        default:
          if (cpu.pc === 0xf836 || cpu.pc === 0xf86c) {
            this.output += "[MONITOR]";
            return;
          }
          if (cpu.pc >= 0xf800)
            throw new Error(`monitor call ${cpu.pc.toString(16)}`);
          cpu.instruction();
          this.instructions++;
          continue;
      }
      cpu.pc = cpu.ret();
    }
    throw new Error("instruction limit");
  }

  /** Puts the source where the editor keeps it: CR after a line, FFh last. */
  load(source: string) {
    const bytes = [...source.replace(/\n/g, "\r")].map((c) => c.charCodeAt(0));
    this.memory.set([...bytes, 13, 0xff], this.layout.text);
  }

  /** Types the text and returns what was printed. */
  type(text: string): string {
    this.output = "";
    for (const char of text) this.keys.push(char.charCodeAt(0));
    this.run();
    return this.output;
  }

  /** The text in the editor's memory, without the last CR and FFh. */
  text(): string {
    const { memory, layout } = this;
    const end = memory.indexOf(0xff, layout.text);
    return Buffer.from(memory.subarray(layout.text, end)).toString("latin1");
  }

  /** Compiles and runs; input is typed after ENTER at the PASCAL> prompt. */
  compile(source: string, input = ""): string {
    this.start();
    this.load(source);
    return this.type("\r" + input);
  }
}
