import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { asm } from "asm8080";
import { LAYOUT, Machine, type Layout } from "./machine";

const ROOT = join(import.meta.dir, "..");
const source = readFileSync(join(ROOT, "src/pascal.asm"), "utf8");
const file = readFileSync(join(ROOT, "original/PASCAL.PKI"));
const original = new Uint8Array(file.subarray(5, 5 + LAYOUT.size));

function assemble(text: string): Uint8Array {
  const sections = asm(text);
  expect(sections.length).toBe(1);
  return new Uint8Array(sections[0].data);
}

/** Address of a label: assembled once more as the last word. */
function addressOf(text: string, label: string): number {
  const data = assemble(
    text.replace(/\n\s*end\s*$/, `\n  dw ${label}\n  end\n`),
  );
  return data[data.length - 2] | (data[data.length - 1] << 8);
}

const program = (declarations: string, body: string) =>
  `PROGRAM T;\n${declarations}\nBEGIN\n${body}\nEND.`;

const machine = new Machine(original);

/** Output of the program between the ENTER echo and the next prompt. */
function run(declarations: string, body: string, input = ""): string {
  return machine
    .compile(program(declarations, body), input)
    .replace(/^\n/, "")
    .replace(/\n+PASCAL> $/, "");
}

/** The same with every run of spaces reduced to one. */
const words = (declarations: string, body: string, input = "") =>
  run(declarations, body, input).trim().split(/\s+/).join(" ");

const FACTORIAL = `PROGRAM FAC;
VAR I,R:INTEGER;
FUNCTION FACTOR(N:INTEGER):INTEGER;
BEGIN
IF N=1 THEN FACTOR:=1 ELSE FACTOR:=N*FACTOR(N-1)
END;
BEGIN
READ(I); R:=FACTOR(I); WRITELN(I:2,R:6)
END.`;

test("source assembles to the original bytes", () => {
  expect(Buffer.from(assemble(source)).equals(Buffer.from(original))).toBe(
    true,
  );
});

test("compiled code is 8080 code placed after the source", () => {
  const text = program("VAR A:INTEGER;", "A:=&1234");
  machine.compile(text);
  const start = LAYOUT.text + text.length + 2;
  const code = Buffer.from(machine.code);
  expect(machine.memory[LAYOUT.programStart]).toBe(start & 255);
  expect(machine.memory[LAYOUT.programStart + 1]).toBe(start >> 8);
  expect(code[0]).toBe(0xc3); // jmp to the body
  expect(code.includes(Buffer.from("213412e5", "hex"))).toBe(true); // lxi h,1234h / push h
  expect(code.includes(Buffer.from("d1e1732372", "hex"))).toBe(true); // pop d / pop h / mov m,e / inx h / mov m,d
});

test("the source is not read while the program runs", () => {
  // The program wipes its own source, then goes on for three more passes.
  const wipe = `I:=&4200; WHILE I<&4240 DO BEGIN I^:=' '; I:=I+1 END;`;
  expect(run("VAR I:INTEGER;", `${wipe}\nFOR I:=1 TO 3 DO WRITE(I*I:3)`)).toBe(
    "  1  4  9",
  );
});

test("recursion, READ from the keyboard", () => {
  expect(machine.compile(FACTORIAL, "7\r")).toContain(" 7  5040");
});

test("READ takes numbers after DATA", () => {
  const text = `${program("VAR I,J:INTEGER;", "READ(I,J); WRITE(I+J:3)")}\nDATA 12 30`;
  expect(machine.compile(text)).toBe("\n 42\n\nPASCAL> ");
});

test("integers", () => {
  expect(
    words("", "WRITE(2+3*4,7 DIV 2,7 MOD 2,-7 DIV 2,-7 MOD 2,&FF,255:-4)"),
  ).toBe("14 3 1 -3 -1 25500FF");
  // Neither overflow nor division by zero is checked.
  expect(words("", "WRITE(300*300,32767+1,1 DIV 0)")).toBe("24464 -32768 -1");
});

test("relations bind tighter than AND, OR, XOR", () => {
  expect(
    run(
      "VAR A,B:INTEGER;",
      "A:=5; B:=-3; IF A>0 AND B<1 THEN WRITE('YES') ELSE WRITE('NO')",
    ),
  ).toBe("YES");
  expect(words("", "WRITE(TRUE OR TRUE XOR TRUE)")).toBe("FALSE");
});

test("reals", () => {
  expect(
    words("", "WRITE(1/3,SQRT(2),SIN(1),COS(1),EXP(1))"),
  ).toMatchSnapshot();
  expect(
    words("", "WRITE(LN(2),ARCTAN(1),2.5E10,SIN(1):10:5)"),
  ).toMatchSnapshot();
  expect(words("", "WRITE(ROUND(2.5),TRUNC(2.9),TRUNC(-2.9))")).toBe("3 2 -2");
});

test("FOR leaves the variable past the limit", () => {
  expect(
    run(
      "VAR I:INTEGER;",
      "FOR I:=1 TO 3 DO WRITE(I:2); WRITE(I:2); FOR I:=5 TO 3 DO WRITE('X')",
    ),
  ).toBe(" 1 2 3 4");
});

test("CASE: ELSE needs a semicolon, no match falls through", () => {
  const body = (separator: string) =>
    `FOR I:=1 TO 3 DO CASE I OF 1:WRITE('A'); 2:WRITE('B')${separator} ELSE WRITE('?') END`;
  expect(run("VAR I:INTEGER;", body(";"))).toBe("AB?");
  expect(run("VAR I:INTEGER;", body(""))).toContain("SYNTAX ERROR");
  expect(
    run("VAR I:INTEGER;", "I:=9; CASE I OF 1:WRITE('A') END; WRITE('Z')"),
  ).toBe("Z");
});

test("records, pointers, NEW, WITH", () => {
  expect(
    run(
      "TYPE P=^N; N=RECORD V:INTEGER; X:P END;\nVAR A,B:P; I:INTEGER;",
      `A:=NIL;
FOR I:=1 TO 4 DO BEGIN NEW(B); B^.V:=I*I; B^.X:=A; A:=B END;
WHILE A<>NIL DO BEGIN WITH A^ DO WRITE(V:4); A:=A^.X END`,
    ),
  ).toBe("  16   9   4   1");
});

test("FORWARD and mutual recursion", () => {
  expect(
    run(
      `PROCEDURE Q(I:INTEGER);FORWARD;
PROCEDURE P(I:INTEGER); BEGIN IF I>0 THEN Q(I-1) END;
PROCEDURE Q; BEGIN WRITE(I:2); P(I) END;`,
      "P(3)",
    ),
  ).toBe(" 2 1 0");
});

test("VAR parameter; VAR section only before procedures", () => {
  const swap = "PROCEDURE P(VAR X:INTEGER; Y:INTEGER); BEGIN X:=X+Y; Y:=0 END;";
  expect(run(`VAR A:INTEGER;\n${swap}`, "A:=1; P(A,5); WRITE(A:2)")).toBe(" 6");
  expect(run(`${swap}\nVAR A:INTEGER;`, "A:=1")).toContain("SYNTAX ERROR");
});

test("INTEGER^ is a byte of memory", () => {
  expect(run("VAR I:INTEGER;", "I:=&7000; I^:='Q'; WRITE(I^)")).toBe("Q");
});

test("#hex puts machine code into the program", () => {
  // mvi c,'!' / call mon_putc
  expect(run("", "#0E,21,CD,09,F8;\nWRITE('A')")).toBe("!A");
});

test("CONST keeps the place in the text, not the value", () => {
  // Only the first constant of 3*2 is taken, a bad value is silent until used.
  expect(words("CONST N=3*2;", "WRITE(N)")).toBe("3");
  expect(run("CONST N=ZZZ;", "WRITE('OK')")).toBe("OK");
  expect(run("CONST N=ZZZ;", "WRITE(N)")).toContain("SYNTAX ERROR");
});

test("compile-time errors show the place", () => {
  expect(run("VAR A:INTEGER;", "A:='X'")).toEndWith("A:='X'\nINCORRECT TYPE");
  expect(run("", "WRITE(B)")).toContain("WRITE(__B)");
  expect(run("", "WRITE(B)")).toEndWith("SYNTAX ERROR");
});

test("a run-time error is located by compiling again", () => {
  expect(run("VAR X:REAL;", "X:=1/0;\nWRITE(X)")).toContain("ERROR 00");
  expect(machine.type(" ")).toEndWith("BEGIN\nX:=1/0\n\nPASCAL> ");
  expect(
    run("VAR A:ARRAY[1..5] OF INTEGER; I:INTEGER;", "I:=6;\nA[I]:=1"),
  ).toBe("\nINCORRECT TYPE");
});

const SYNTAX = "SYNTAX ERROR";
const TYPE = "INCORRECT TYPE";

test("procedure parameters as in Jensen and Wirth, not ISO 7185", () => {
  const print = "PROCEDURE W(X:INTEGER); BEGIN WRITE(X:2) END;";
  expect(
    run(`${print}\nPROCEDURE P(PROCEDURE Q); BEGIN Q(7) END;`, "P(W)"),
  ).toBe(" 7");
  expect(
    run(
      `${print}\nPROCEDURE P(PROCEDURE Q(X:INTEGER)); BEGIN Q(7) END;`,
      "P(W)",
    ),
  ).toContain(SYNTAX);
});

test("sections: LABEL, CONST, TYPE, VAR, each once", () => {
  expect(
    run("LABEL 1; CONST A=1; TYPE T=INTEGER; VAR I:T;", "1: I:=A; WRITE(I:2)"),
  ).toBe(" 1");
  expect(run("CONST A=1; LABEL 1;", "1:")).toContain(SYNTAX);
  expect(run("VAR I:INTEGER;\nVAR J:INTEGER;", "I:=1")).toContain(SYNTAX);
});

for (const [declarations, body] of [
  ["VAR S:STRING;", ""],
  ["VAR S:BYTE;", ""],
  ["VAR S:SET OF CHAR;", ""],
  ["VAR S:FILE OF CHAR;", ""],
  ["VAR S:PACKED ARRAY[1..2] OF CHAR;", ""],
  ["TYPE R=RECORD CASE B:BOOLEAN OF TRUE:(X:INTEGER) END;", ""],
  ["CONST A:INTEGER=5;", ""],
  ["VAR A:INTEGER ABSOLUTE 5;", ""],
  ["", "WRITE($FF)"],
  ["", "WRITE(#FF)"],
  ["", "WRITE(1 SHL 2)"],
  ["", "INLINE(0)"],
  ["", "EXIT"],
  ["", "{X} WRITE('A')"],
  ["", "IF EOLN THEN"],
  ["", "WRITE ('A')"],
  ["", "WRITE( 1)"],
  ["VAR A:INTEGER;", "A :=1"],
])
  test(`not in the language: ${declarations}${body}`, () => {
    expect(run(declarations, body)).toContain(SYNTAX);
  });

test("no file list in the program heading", () => {
  expect(machine.compile("PROGRAM T(INPUT,OUTPUT);\nBEGIN\nEND.")).toContain(
    SYNTAX,
  );
});

test("subranges are kept as an offset from the lower bound", () => {
  const vars = "VAR X:5..9; I:INTEGER;";
  expect(run(vars, "X:=7; I:=X; WRITE(I:2,ORD(X):2)")).toBe(" 7 2");
  expect(run(vars, "X:=7; I:=X+1")).toContain(TYPE);
  expect(run(vars, "X:=7; WRITE(X)")).toContain(TYPE);
});

test("arrays match by structure, records by declaration", () => {
  const two = (type: string) => `VAR A:${type}; B:${type};`;
  expect(
    run(two("ARRAY[1..3] OF INTEGER"), "A[2]:=4; B:=A; WRITE(B[2]:2)"),
  ).toBe(" 4");
  expect(run(two("RECORD X:INTEGER END"), "B:=A")).toContain(TYPE);
});

test("character arrays take a string but cannot be written", () => {
  const vars = "VAR S:ARRAY[1..5] OF CHAR;";
  expect(run(vars, "S:='HELLO'; WRITE(S[1],S[5])")).toBe("HO");
  expect(run(vars, "S:='HELLO'; WRITE(S)")).toContain(TYPE);
});

test("MOD takes the sign of the quotient", () => {
  expect(run("", "WRITE(7 MOD 3:3,-7 MOD 3:3,7 MOD -3:3,-7 MOD -3:3)")).toBe(
    "  1 -1 -1  1",
  );
});

test("an empty string overwrites memory", () => {
  const victim = new Machine(original);
  expect(() => victim.compile(program("", "WRITE('')"))).toThrow("write to");
});

const SESSION: [string, string][] = [
  [FACTORIAL, "7\r"],
  [
    program(
      `CONST N=5; HI='HI';
TYPE COLOR=(RED,GREEN,BLUE); P=^R; R=RECORD V:INTEGER; X:P END;
VAR A:ARRAY[1..N] OF REAL; I:INTEGER; C:COLOR; H:P; K:CHAR;
FUNCTION TWICE(FUNCTION F:REAL; Y:REAL):REAL;
BEGIN TWICE:=2*F(Y) END;
FUNCTION HALF(X:REAL):REAL; BEGIN HALF:=X/2 END;`,
      `FOR I:=1 TO N DO A[I]:=SQRT(I)+SIN(I)*COS(I)-LN(I)/EXP(I);
FOR I:=N DOWNTO 1 DO WRITELN(A[I],A[I]:9:3,ARCTAN(I),SQR(I));
FOR C:=RED TO BLUE DO CASE C OF RED:WRITE('R'); GREEN:WRITE('G'); ELSE WRITE('B') END;
NEW(H); WITH H^ DO BEGIN V:=7; X:=NIL; WRITE(V:3) END;
REPEAT I:=I+3 UNTIL I>9; WRITELN(I:4,HI,ODD(I),1E30,1.5E-9,0.1);
RAND(1); WRITELN(RND,RND); K:='A'; WRITELN(SUCC(K),PRED(K),ORD(K),I:-4);`,
    ),
    "",
  ],
  [program("VAR X:REAL;", "X:=1/0"), " "],
  [program("VAR X:REAL;", "X:=LN(-1)"), " "],
  [program("VAR I:1..3;", "I:=2; I:=I+2"), " "],
  [program("VAR I:INTEGER;", "I:=1.5"), ""],
  [program("", "GOTO 5"), ""],
  [program("VAR A:ARRAY[1..20000] OF INTEGER;", "A[1]:=1"), ""],
];

// The number after ERROR is the high part of an address in the library.
const plain = (output: string) => output.replace(/ERROR ../g, "ERROR");

function play(image: Uint8Array, entry?: number, layout?: Layout) {
  const player = new Machine(image, entry, layout);
  return SESSION.map(([text, input]) => plain(player.compile(text, input)));
}

const CLEAR = "\x1f";
const ESC = "\x1b";

// Everything by keyboard: a new text, run, back to the editor, replace, run.
function edit(image: Uint8Array, layout?: Layout) {
  const editor = new Machine(image, 0, layout);
  const text = () => editor.text().split("\r");
  const log: unknown[] = [];
  editor.type("Y");
  editor.type("PROGRAM E;\rBEGIN\rWRITE(1:3)\rEND.\r");
  log.push(text());
  editor.type(CLEAR); // end of input
  log.push(editor.type(CLEAR)); // to the compiler
  log.push(editor.type("\r"));
  editor.type(CLEAR); // back to the editor
  log.push(text());
  editor.type(`${ESC}L1:3=42:5\r`);
  log.push(text());
  editor.type(CLEAR);
  log.push(editor.type("\r"));
  return log;
}

test("editor", () => {
  expect(edit(original)).toMatchSnapshot();
});

// A zero byte goes in front of routines that nothing falls into. Everything
// after it moves, so an address left as a number breaks the program. The
// program ends right below its variables, so they and the text move as well.
const RAM_SHIFT = 0x400;

function shift(text: string, first: number, step: number) {
  const lines = text.split("\n");
  const result: string[] = [];
  let last = "";
  let started = false;
  let places = 0;
  let pads = 0;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (line.startsWith("set_text_end:")) started = true;
    const cell = line.match(/^(\w+\s+equ )(4[0-2][0-9A-F]{2})h/);
    if (cell) {
      const moved = (parseInt(cell[2], 16) + RAM_SHIFT).toString(16);
      line = `${cell[1]}${moved}h`;
    }
    const header = line.startsWith(";---") && !lines[i - 1]?.startsWith(";");
    if (started && header && /^(jmp .*|ret|pchl)$/.test(last)) {
      if (places >= first && (places - first) % step === 0) {
        result.push("  db 0");
        pads++;
      }
      places++;
      last = "";
    }
    result.push(line);
    const code = line
      .replace(/;.*/, "")
      .replace(/^[@\w]+:/, "")
      .trim();
    if (code) last = code;
  }
  return { text: result.join("\n"), pads };
}

test("session", () => {
  expect(play(original)).toMatchSnapshot();
});

for (const [first, step] of [
  [0, 1],
  [0, 2],
  [1, 2],
  [3, 5],
]) {
  test(`moved code behaves the same: every ${step} from ${first}`, () => {
    const { text, pads } = shift(source, first, step);
    const image = assemble(text);
    expect(pads).toBeGreaterThan(20);
    expect(image.length).toBe(LAYOUT.size + pads);
    const compiler = addressOf(text, "compiler");
    const layout = {
      size: image.length,
      text: LAYOUT.text + RAM_SHIFT,
      programStart: LAYOUT.programStart + RAM_SHIFT,
      codeAddress: LAYOUT.codeAddress + RAM_SHIFT,
    };
    expect(play(image, compiler, layout)).toEqual(play(original));
    expect(edit(image, layout)).toEqual(edit(original));
  });
}
