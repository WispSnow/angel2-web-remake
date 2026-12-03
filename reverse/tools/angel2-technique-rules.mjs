#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const DATA_SEGMENT = 0x1eba;
const DATA_LINEAR_BASE = DATA_SEGMENT * 16;
const CLASS_MENU_TABLE = 0x41ce;
const SPECIAL_DISPATCH_TABLE = 0x52a2;
const SENTINEL = 0xffff;

/**
 * The action-menu classifier compares the acting unit's class code against
 * three inline chains. Which menu a class gets is decided here, not by the
 * tiered table at DS:41CE, so the chains are the authority for
 * `basic/ranged/technique` and DS:41CE only supplies tier contents.
 */
const MENU_CLASSIFIER_CHAINS = {
  basic: { compareOffset: 0x6773, loadAddress: "0000:6770" },
  ranged: { compareOffset: 0x67d2, loadAddress: "0000:67D2" },
  technique: { compareOffset: 0x67f2, loadAddress: "0000:67EF" },
};

const EXPECTED_MENU_CLASSIFIER = {
  basic: ["0A", "1A", "2A", "0B", "1B", "0C", "1C", "0E", "1E", "2E",
    "0F", "1F", "0G", "1G", "2G", "0H", "1H", "0N"],
  ranged: ["3A", "0I", "1I"],
  technique: ["4A", "5A", "0D", "1D", "2D", "0J", "1J", "0K", "1K", "0L",
    "1L", "2L", "3E", "1N"],
};

const CODE_SIGNATURES = [
  { address: "0000:719B", offset: 0x719b, hex: "833e4a3d537401c3e89408a1161fa3bf77e8beff" },
  { address: "0000:722B", offset: 0x722b, hex: "e440a801740f8b1ec177e8f2dda19d313d30457404e82100" },
  { address: "0000:7264", offset: 0x7264, hex: "a1430d3d3341740b3d304974263d31497441c3ba1400" },
  { address: "0000:7277", offset: 0x7277, hex: "ba1400e86600b91e0003c8a1c1779a0c004717ba0400e8530083c108e86900c3" },
  { address: "0000:7297", offset: 0x7297, hex: "ba1400e84600b9460003c8a1c1779a0c004717ba0500e8330083c10de84900c3" },
  { address: "0000:72B7", offset: 0x72b7, hex: "c706181f0600c7060f1f32009a04009d13ba1400e81500b9320003c8e8ce59ba0500e8070083c10de81d00c3" },
  { address: "0000:72E3", offset: 0x72e3, hex: "2e8a26fe72e44002c4b4003bc272072e2816fe72ebea2ea2fe72c3" },
  { address: "0000:CCA4", offset: 0xcca4, hex: "518b36bf778b3ec1779a2900de179aac009d1359c706181f0600a1c1779a06004a16ba0500e83e0303c883c10dc3" },
  { address: "1747:0086", offset: 0x174f6, hex: "9acf6300008bc8cb" },
  { address: "164A:0047", offset: 0x164ed, hex: "9acf6300008bc8cb" },
  { address: "0000:75E4", offset: 0x75e4, hex: "e8cdff83fa597401c3a1161fa3bf77a14a3d2ea32b773d31" },
  { address: "0000:75FA", offset: 0x75fa, hex: "3d31437503e9ae003d32437503e9a6003d33437503e99e003d34437503e99600" },
  { address: "0000:76B0", offset: 0x76b0, hex: "a1161fa3c177a1a052ffd0e841fcebc0" },
  { address: "0000:CB0B", offset: 0xcb0b, hex: "a1c177b91400c706181f03009a0200db15ba0200e8e80403c883c108c3" },
  { address: "0000:CB28", offset: 0xcb28, hex: "a1c177b91400c706181f04009a0000e815ba0200e8cb0403c883c10ac3" },
  { address: "0000:CB45", offset: 0xcb45, hex: "a1c177b91400c706181f04009a0200f615ba0300e8ae0403c883c10cc3" },
  { address: "0000:CB62", offset: 0xcb62, hex: "a1c177b91400c706181f05009a04000816ba0300e8910403c883c10fc3" },
  { address: "0000:CB7F", offset: 0xcb7f, hex: "bb1200e842043d6c007203b86c008bc8a1c177c706181f05" },
  { address: "0000:CCF1", offset: 0xccf1, hex: "a1c177b914009a000074163c4e740cba0200e804038b" },
  { address: "0000:CD6D", offset: 0xcd6d, hex: "a1c177b91400c706181f0400ba00009a0c001b11b90500c3" },
  { address: "0000:CD85", offset: 0xcd85, hex: "a1c177b91400c706181f0400ba01009a0c001b11b90500c3" },
  { address: "0000:CD9D", offset: 0xcd9d, hex: "a1c177b91400c706181f0400ba02009a0c001b11b90500c3" },
  { address: "0000:CDB5", offset: 0xcdb5, hex: "a1c177c706181f0300b901009a0400da15c3a1c177c7" },
  { address: "0000:CDD9", offset: 0xcdd9, hex: "a1c177c706181f0400b903009a0400da15c3" },
  { address: "0000:CFC7", offset: 0xcfc7, hex: "538b1ec177900ee8878033d2a1c3315bf7e3bb6400f7" },
  { address: "0000:628E", offset: 0x628e, hex: "c606485d4e890e3052a33452a33652a17afaa32652c7067afa4e002ec7062784" },
  { address: "0000:63CF", offset: 0x63cf, hex: "e8bb9ee8ed32e8f6eb9a00004d18c6067cfa4ec6067dfa4e2ec7" },
  { address: "1000:11BC", offset: 0x111bc, hex: "8916e00c9a8e620000e888019afc7b0000e8ae00a180f8be" },
  { address: "1000:127E", offset: 0x1127e, hex: "a1e00c3d0000740a3d0100740f3d02007414c706e20c5201e81500c3c706e20c7001e84100c3c706e20c7001e86d00" },
  { address: "1000:1350", offset: 0x11350, hex: "33d2a19253bb3200f7e3030690538bd8a1a9018ec0b9070051b90a008bfbb80100f3aa83c33259e2efc3" },
  { address: "1000:591C", offset: 0x1591c, hex: "a180f89af6f70000e80100cbc7062660" },
  { address: "1000:5928", offset: 0x15928, hex: "c70626600000b9c409518b3e2660a124008ec0268a053c00" },
  { address: "1000:5CA0", offset: 0x15ca0, hex: "8b1e36529a58500000a19f31a3d86033d2a1c3318b1e" },
  { address: "1000:6771", offset: 0x16771, hex: "c606c8684e9a8e620000a180f88ec0bf0000b90a00bb" },
  { address: "1000:6814", offset: 0x16814, hex: "a1a9018ec033ff33c0b9c40951268a253ae072028ac45947e2f232e448a3c968c3" },
  { address: "1000:6846", offset: 0x16846, hex: "8b1ec968268a053ac3750b893e34529a2b640000eb1f3ac3721b8a16f61ea124008ec0268a053c00740b3ac27407893e3452e84f00" },
  { address: "1000:6974", offset: 0x16974, hex: "a1a9018ec0268a043ad07704b94e00c3" },
  { address: "1000:69B6", offset: 0x169b6, hex: "a1a9018ec0b80000268804c606c86859b95900c3" },
  { address: "1000:69FA", offset: 0x169fa, hex: "8bdf9a58500000f706ab3100807401c3813e9d313150" },
  { address: "1000:6EE0", offset: 0x16ee0, hex: "a30e6cc7060a6c00009a00004d18a180f88ec0bf0000" },
  { address: "1000:6EF3", offset: 0x16ef3, hex: "bf0000b91400bb04009a8efd0000a180f8be05029a0a003719" },
  { address: "1000:6F11", offset: 0x16f11, hex: "bf0000b92400bb03009a8efd0000" },
  { address: "1000:7166", offset: 0x17166, hex: "a3b46cc706b06c0000e80f00e851009acf6300008b0e" },
  { address: "0000:72FF", offset: 0x72ff, hex: "518b1ebf77900ee84fdd599a7d01b618c3" },
  { address: "0000:D00A", offset: 0xd00a, hex: "2e8a2625d0e44002c4b4003bc272072e281625d0ebea2ea225d0c3" },
  { address: "1000:8CDD", offset: 0x18cdd, hex: "8b36b9318b440203c1894402" },
  { address: "1000:736D", offset: 0x1736d, hex: "8b1e34529a58500000f706ab3100807401c3a19f312b" },
  { address: "1000:73B6", offset: 0x173b6, hex: "a3c86ce80400e83b00cb" },
  { address: "1000:73C0", offset: 0x173c0, hex: "a1c86c3d0000740b3d010074133d0200741bc3c706c46c0a00c706c66c0a00c3c706c46c0f00c706c66c0f00c3c706c46c1400c706c66c1400c3" },
  { address: "1000:73FA", offset: 0x173fa, hex: "b8ba1e8ed88a16f61eb9c40933ff515752a1a9018ec0268a053c007421a2d06ca124008ec0268a053c0074123ac2750e893e34528bdf9a58500000e807005a5f5947e2cac3" },
  { address: "1000:743F", offset: 0x1743f, hex: "8b16c46ce81a000306c66ca3d16ca19f312b06d16c7303b800008b36b9318904c3" },
  { address: "1000:7460", offset: 0x17460, hex: "2e8a26cb00e44002c4b4003bc272072e2816cb00ebea2ea2cb" },
  { address: "1000:7C92", offset: 0x17c92, hex: "8bd8a1a7018ec0a1792e268807402688470140268847" },
  { address: "1000:7CB4", offset: 0x17cb4, hex: "8bd8a1a7018ec0a17b2e268807402688470140268847" },
  { address: "1000:8D94", offset: 0x18d94, hex: "81fb314c7503e9a60081fb324c7503e99d0081fb334c" },
  { address: "0000:702D", offset: 0x702d, hex: "813e430d314e741f" },
  { address: "0000:7054", offset: 0x7054, hex: "e81e04c3" },
  { address: "0000:7475", offset: 0x7475, hex: "a1430d3d314e7401c38b1e161fe8a5dbb8c800a3181fc7060f1f30009a04009d13" },
  { address: "0000:74C9", offset: 0x74c9, hex: "e892033c0074dce8ad033c0075d5" },
  { address: "0000:74D7", offset: 0x74d7, hex: "8b36161f8b3e095a9a2900de179a4201de17891e5052" },
  { address: "0000:74ED", offset: 0x74ed, hex: "c7064a3d5359a122008ec08b1e5052268a070c80268807891e161fc3" },
  { address: "0000:7318", offset: 0x7318, hex: "8b1e161fe80bdda1c531a3181f" },
  { address: "0000:7336", offset: 0x7336, hex: "813e430d304e7407c7060f1f4d00c3c7060f1f3000c3" },
  { address: "0000:7379", offset: 0x7379, hex: "e8e2043c0074d9e8fd043c0075d2" },
  { address: "1000:3BB0", offset: 0x13bb0, hex: "833e0f1f307401c38bdf031e111fe88901e802033d63007416268a078acdfec9740d3ac1730926880fc606131f59c3" },
  { address: "1000:3C5C", offset: 0x13c5c, hex: "8bdf031e111fe8f2002e3a06890074043c00751b" },
  { address: "1000:3C70", offset: 0x13c70, hex: "e8d700e850023d630074103d6200740b" },
  // Technique target loop: range != 0 (785E), side map != 0 (7890), then the absolute-side filter.
  { address: "0000:76FC", offset: 0x76fc, hex: "e85f013c0074e6e88a013c0074dfe8130083fa4e74d7a1095aa3c177" },
  { address: "0000:7720", offset: 0x7720, hex: "2e8b1e2b779a3402b618c3" },
  { address: "0000:7890", offset: 0x7890, hex: "a124008ec08b36095a268a04c3" },
  { address: "1000:8DF7", offset: 0x18df7, hex: "81fb49417446" },
  { address: "1000:8E3F", offset: 0x18e3f, hex: "ba5900cb3c017404ba5900cbba4e00cb3c027404ba5900cbba4e00cb" },
  // Ice success flag: the 1C stub alone returns without reloading AL from DS:68C8.
  { address: "1000:6740", offset: 0x16740, hex: "c706181f0300e82800cbc706181f0400e81e00a0c868cbc706181f0500e81100a0c868cbc706181f0600e80400a0c868cb" },
  { address: "1000:69C1", offset: 0x169c1, hex: "c606c86859b95900c3" },
  { address: "1000:6A30", offset: 0x16a30, hex: "b0018b1ecb318887933cc606c86859c3b0018b1ecb318887de3cc606c86859c3" },
  { address: "0000:63F9", offset: 0x63f9, hex: "a19379cb" },
  // Fire: per-point tick through the guarded decrement, then the +0C clear.
  { address: "1000:62B0", offset: 0x162b0, hex: "c7062a5201008b0e305283f9007409519ad664000059e2f79acf630000cb" },
  { address: "0000:64D6", offset: 0x64d6, hex: "9a00004d188b363652e85b133d0000741cbe3852a136529a10004d18a13652e8ad178b0e2a52e8b76eb85900cbb84e00cb" },
  { address: "0000:783D", offset: 0x783d, hex: "8bdee8e8d7f706ab3100807401c3a19f31483d00007d03b800008b1eb9318907c3" },
  { address: "0000:CB9D", offset: 0xcb9d, hex: "8bc8e85904ba0200e8620403c883c108c3" },
  { address: "0000:CFFB", offset: 0xcffb, hex: "518b1ec177e827809a6f01b61859c3" },
  { address: "1000:8CCF", offset: 0x18ccf, hex: "8b36b9318b440cb8000089440ccb" },
  // Magic-archer line: selection clears the source, the commit rebuild does not.
  { address: "1000:3FA8", offset: 0x13fa8, hex: "e8d9ffc7064a3d3000c7060f1f32000ee819fae85600" },
  { address: "1000:4014", offset: 0x14014, hex: "a1a9018ec08b3e161fb8000026880526884501268845ff26884532268845cec3" },
  { address: "1000:1FF1", offset: 0x11ff1, hex: "c706181f0600c7060f1f32009a04009d13ba0a00e80e00b9320003c8b8a4cc9adeca0000c3" },
  { address: "1000:6532", offset: 0x16532, hex: "89367c689a0c00de17893e8068893e82688bc79a386400008b1e80689a585000009a91540000" },
  { address: "0000:644D", offset: 0x644d, hex: "a124008ec0268a043c0174053c02740dc3813ef41e43597410e8d413c3813ef41e434d7404e8c813c3c3" },
  { address: "1000:7EFB", offset: 0x17efb, hex: "8bdf031ea777268a2f3ae97301c38acd8ad6891ea577c3" },
  // Construction and the shared mode-M builder with its enemy-adjacent reservation.
  { address: "0000:76C0", offset: 0x76c0, hex: "c706181f0500c7060f1f4d009a04009d13e859009aac009d13c3" },
  { address: "1000:39D4", offset: 0x139d4, hex: "a1161fa3f71e9ad30e4711e82b00e88700e88503e86f00e89e00e8d403e8fa06cb" },
  { address: "1000:3A0D", offset: 0x13a0d, hex: "833e0f1f597437813e0f1f4659742f813e0f1f43597427833e0f1f4d7427813e0f1f464d741f813e0f1f434d7417833e0f1f417410813e0f1f46417408c32ec606890002c32ec606890001c3" },
  { address: "1000:3D9C", offset: 0x13d9c, hex: "833e0f1f4d7408833e0f1f417401c3a124008ec0c7061a1f5304c7060b1f6b042e8a168900e84e00c3" },
  { address: "1000:3E23", offset: 0x13e23, hex: "3c0074043ac27501c306e841fde854fde846fde859fd07c38bfe033e111f268a2580fc007537a1a7018ec033db268a1d03db8baf7d2e06a126008ec033db268a5e000703dbe81b033d630074103d6200740ba1a9018ec0b0ff268805c3c3" },
  { address: "1000:3E81", offset: 0x13e81, hex: "3cff7401c3268a44ce3cff74043c01772a268a44323cff74043c01771e268a44ff3cff74043c017712268a44013cff74043c017706b000268804c3b001268804c3" },
  { address: "1000:3C8C", offset: 0x13c8c, hex: "8acd2ac8720f740d3ace760926880fc606131f59c3c3" },
  { address: "1000:40C2", offset: 0x140c2, hex: "c7060f1f30000ee808f9cb" },
];

/**
 * `1000:8D94` (far-called as `18B6:0234` from `0000:7725`) is the absolute-side
 * filter of the generic technique target loop. Each entry is `cmp bx,imm16`
 * followed by `jnz +3 / jmp rel16` or `jz rel8`; the jump lands on one of two
 * tails that reject side 1 or side 2. The chain is parsed rather than listed so
 * that the `IA` entry at `1000:8DF7` (where `3D` would complete the stomp set)
 * stays visible.
 */
const TARGET_SIDE_VALIDATOR = 0x18d94;
const TARGET_SIDE_TAIL = Buffer.from("ba5900cb", "hex");
const EXPECTED_TARGET_SIDE_FILTER = {
  1: ["1L", "2L", "3L", "4L", "1F", "2F", "3F", "4F", "1D", "2D", "SD", "SA", "LA", "IP", "IA", "SN"],
  2: ["1I", "2I", "3I", "1H", "2H", "3H", "AD", "AA", "FM", "TR"],
};
/** Player branches at 0000:75FA..762F route these before the generic target loop. */
const VALIDATOR_BYPASS_CODES = ["1C", "2C", "3C", "4C", "OJ", "1K", "2K"];

const EXPECTED_CLASS_MENUS = {
  "4A": [["1F", "1H"], ["1F", "1H"], ["1F", "1H"]],
  "5A": [["1K", "2K"], ["1K", "2K"], ["1K", "2K"]],
  "0D": [["1H", "1I"], ["1H", "1I"], ["1H", "1I"]],
  "1D": [["1F", "1I"], ["1F", "1I"], ["1F", "1I"]],
  "2D": [["1F", "1L", "1C"], ["1F", "1L", "1C"], ["1F", "1L", "1C"]],
  "0J": [["1H", "1I", "AD"], ["1H", "2I", "AD"], ["2H", "3I", "AD", "OJ"]],
  "1J": [["1H", "1I", "AA"], ["2H", "1I", "AA"], ["3H", "2I", "AA", "FM"]],
  "0K": [["1F", "1I", "SD"], ["1F", "1L", "1I", "SD"], ["2F", "1L", "1I", "SD", "TR"]],
  "1K": [["1H", "SA", "LA"], ["1H", "SA", "LA", "IP"], ["1H", "SA", "LA", "IP", "SN"]],
  "0L": [["2F"], ["3F"], ["4F"]],
  "1L": [["2L"], ["3L"], ["4L"]],
  "2L": [["2C"], ["3C"], ["4C"]],
  "3E": [["1D"], ["2D"], ["3D"]],
};

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function hex(value, width = 4) {
  return value.toString(16).toUpperCase().padStart(width, "0");
}

function dataOffset(dsOffset, bytes, buffer) {
  const offset = DATA_LINEAR_BASE + dsOffset;
  if (offset < 0 || offset + bytes > buffer.length) {
    throw new Error(`DS:${hex(dsOffset)} is outside the runtime image`);
  }
  return offset;
}

function decodeCode(word) {
  return String.fromCharCode(word & 0xff, (word >>> 8) & 0xff);
}

function readBig5Dollar(buffer, dsOffset) {
  const start = dataOffset(dsOffset, 1, buffer);
  let end = start;
  while (end < buffer.length && buffer[end] !== 0x24) end += 1;
  if (end === buffer.length) throw new Error(`DS:${hex(dsOffset)} Big5 text has no '$' terminator`);
  const raw = buffer.subarray(start, end);
  return {
    address: `${hex(DATA_SEGMENT)}:${hex(dsOffset)}`,
    text: new TextDecoder("big5", { fatal: true }).decode(raw),
    big5Hex: raw.toString("hex").toUpperCase(),
  };
}

function validateCodeSignatures(buffer) {
  return CODE_SIGNATURES.map((signature) => {
    const expected = Buffer.from(signature.hex, "hex");
    const actual = buffer.subarray(signature.offset, signature.offset + expected.length);
    if (!actual.equals(expected)) throw new Error(`${signature.address}: technique code signature mismatch`);
    return {
      address: signature.address,
      fileOffset: signature.offset,
      bytes: expected.length,
      sha256: sha256(expected),
    };
  });
}

function descriptorIndex(descriptors) {
  const byCode = new Map();
  for (const record of descriptors.records ?? []) {
    for (const code of record.codeVariants ?? []) {
      const matches = byCode.get(code) ?? [];
      matches.push({ record: record.record, name: record.normalizedName });
      byCode.set(code, matches);
    }
  }
  return byCode;
}

function parseMenu(buffer, menuOffset) {
  const entries = [];
  let cursor = menuOffset;
  for (let index = 0; index < 16; index += 1, cursor += 4) {
    const fileOffset = dataOffset(cursor, 4, buffer);
    const labelOffset = buffer.readUInt16LE(fileOffset);
    const actionWord = buffer.readUInt16LE(fileOffset + 2);
    if (labelOffset === SENTINEL) {
      return {
        address: `${hex(DATA_SEGMENT)}:${hex(menuOffset)}`,
        entries,
        terminatorActionCode: decodeCode(actionWord),
      };
    }
    entries.push({
      label: readBig5Dollar(buffer, labelOffset),
      actionCode: decodeCode(actionWord),
      actionWord,
    });
  }
  throw new Error(`menu DS:${hex(menuOffset)} has no sentinel`);
}

/**
 * Reads one inline classifier chain. `cmp ax,imm16 / je rel8` (0x6773, 0x67F2)
 * and `cmp word [0D43],imm16 / je rel8` (0x67D2) are the two encodings the
 * release uses; both terminate at the `ret` that follows the last comparison.
 */
function parseClassCodeChain(buffer, offset) {
  const codes = [];
  let cursor = offset;
  for (let index = 0; index < 64; index += 1) {
    let classWord;
    if (buffer[cursor] === 0x3d) {
      classWord = buffer.readUInt16LE(cursor + 1);
      cursor += 3;
    } else if (buffer[cursor] === 0x81 && buffer[cursor + 1] === 0x3e
      && buffer.readUInt16LE(cursor + 2) === 0x0d43) {
      classWord = buffer.readUInt16LE(cursor + 4);
      cursor += 6;
    } else {
      break;
    }
    if (buffer[cursor] !== 0x74) {
      throw new Error(`0000:${hex(cursor)}: classifier comparison is not followed by je`);
    }
    cursor += 2;
    codes.push(decodeCode(classWord));
  }
  if (codes.length === 0) throw new Error(`0000:${hex(offset)}: empty classifier chain`);
  if (buffer[cursor] !== 0xc3) {
    throw new Error(`0000:${hex(cursor)}: classifier chain does not end in ret`);
  }
  return { codes, endOffset: cursor };
}

/**
 * `1N/半龍戰士` reaches the 技術 menu through the classifier chain but has no
 * DS:41CE tier table. `0000:702D` tests the class code before any table lookup
 * and routes it to a dedicated handler, so the class has exactly one technique
 * with no submenu, no action code and no dispatch-table entry.
 */
function parseMenuClassifier(buffer, descriptorsByCode) {
  const groups = Object.fromEntries(Object.entries(MENU_CLASSIFIER_CHAINS)
    .map(([menu, { compareOffset, loadAddress }]) => {
      const { codes, endOffset } = parseClassCodeChain(buffer, compareOffset);
      const expected = EXPECTED_MENU_CLASSIFIER[menu];
      if (codes.join(",") !== expected.join(",")) {
        throw new Error(`${menu} action-menu chain differs from the recovered runtime: ${codes.join(" ")}`);
      }
      return [menu, {
        loadAddress,
        chainAddress: `0000:${hex(compareOffset)}`,
        endAddress: `0000:${hex(endOffset)}`,
        classCodes: codes,
        descriptorMatches: codes.map((code) => ({
          classCode: code,
          matches: descriptorsByCode.get(code) ?? [],
        })),
      }];
    }));
  const overlap = groups.basic.classCodes
    .filter((code) => groups.ranged.classCodes.includes(code)
      || groups.technique.classCodes.includes(code));
  if (overlap.length > 0) {
    throw new Error(`action-menu chains overlap on ${overlap.join(",")}`);
  }
  return groups;
}

function halfDragonDirectTechnique(buffer, techniqueClassCodes, tieredClassCodes) {
  const directCodes = techniqueClassCodes.filter((code) => !tieredClassCodes.includes(code));
  if (directCodes.join(",") !== "1N") {
    throw new Error(`expected 1N as the only direct-handler technique class, got ${directCodes.join(",")}`);
  }
  const branchWord = buffer.readUInt16LE(0x702d + 4);
  const propagationSeed = buffer.readUInt16LE(0x7485 + 1);
  const propagationMode = buffer.readUInt16LE(0x748b + 4);
  if (decodeCode(branchWord) !== "1N") {
    throw new Error("0000:702D no longer branches on the 1N class code");
  }
  return {
    classCode: "1N",
    branch: "0000:702D",
    handler: "0000:7475",
    boundary: "tested before the DS:41CE lookup at 0000:7066, so 1N never reads a tier table, the DS:524C tier selector or the DS:52A2 dispatch table",
    visibleActionCode: null,
    submenu: null,
    range: {
      seedWrite: "0000:7485",
      seed: propagationSeed,
      modeWrite: "0000:748B",
      mode: String.fromCharCode(propagationMode & 0xff),
      builder: "139D:0004",
      semantics: "propagation mode '0' at 1000:3BB0 subtracts a flat 1 per step, rejects only movement rule 99, and never reads the side map, so the flood crosses occupied cells",
      gridCells: 2500,
      note: "the 50x50 grid has a maximum Manhattan distance of 98, so a seed of 200 reaches every cell the terrain permits",
    },
    landing: {
      rangeValidator: "0000:785E",
      occupancyValidator: "0000:7880",
      rule: "range-map value must be non-zero and the unit-slot map DS:0022 byte must be 0",
      sharedWith: "0000:7379, the identical pair used by the ordinary 移動 confirm path",
    },
    commit: {
      presentation: ["17DE:0029", "17DE:0142"],
      presentationNote: "reuses the ordinary movement predecessor walk and step animation rather than an instant blink",
      address: "0000:74ED",
      effect: "moves the actor to the selected cell and sets bit 7 (0x80) immediately",
      followUpAttack: false,
      followUpNote: "the ordinary 移動 path calls 139D:0527 and offers 攻擊 when an enemy is adjacent; the 1N technique path returns with the action already spent",
      damage: null,
      experience: null,
    },
    ai: {
      dispatch: "ordinary",
      producer: null,
      boundary: "1N sits in the 1000:171F ordinary AI chain and no AI entry tests the 1N class code, so the original never lets an enemy 半龍戰士 use it",
    },
  };
}

function parseClassMenus(buffer, descriptorsByCode) {
  const classes = [];
  let cursor = CLASS_MENU_TABLE;
  for (let index = 0; index < 32; index += 1, cursor += 4) {
    const fileOffset = dataOffset(cursor, 4, buffer);
    const classWord = buffer.readUInt16LE(fileOffset);
    if (classWord === SENTINEL) break;
    const classCode = decodeCode(classWord);
    const pointerTable = buffer.readUInt16LE(fileOffset + 2);
    const tierMenuOffsets = Array.from({ length: 3 }, (_, tier) =>
      buffer.readUInt16LE(dataOffset(pointerTable + tier * 2, 2, buffer)));
    const tiers = tierMenuOffsets.map((menuOffset, tier) => ({
      tier: tier + 1,
      ...parseMenu(buffer, menuOffset),
    }));
    const expected = EXPECTED_CLASS_MENUS[classCode];
    if (expected === undefined || !tiers.every((tier, tierIndex) =>
      tier.entries.map((entry) => entry.actionCode).join(",") === expected[tierIndex].join(","))) {
      throw new Error(`${classCode}: native technique menu differs from the recovered expectation`);
    }
    classes.push({
      classCode,
      classWord,
      descriptorMatches: descriptorsByCode.get(classCode) ?? [],
      tierPointerTable: `${hex(DATA_SEGMENT)}:${hex(pointerTable)}`,
      tiers,
    });
  }
  if (classes.length !== 13) throw new Error(`expected 13 tiered technique-menu classes, got ${classes.length}`);
  return classes;
}

function parseDispatchTable(buffer) {
  const entries = [];
  let cursor = SPECIAL_DISPATCH_TABLE;
  for (let index = 0; index < 64; index += 1, cursor += 6) {
    const fileOffset = dataOffset(cursor, 6, buffer);
    const actionWord = buffer.readUInt16LE(fileOffset);
    if (actionWord === SENTINEL) break;
    entries.push({
      index,
      actionCode: decodeCode(actionWord),
      actionWord,
      handler: `0000:${hex(buffer.readUInt16LE(fileOffset + 2))}`,
      selectionRadius: buffer.readUInt16LE(fileOffset + 4),
    });
  }
  if (entries.length !== 36) throw new Error(`expected 36 technique dispatch entries, got ${entries.length}`);
  return entries;
}

function directNearCallers(buffer, target) {
  const callers = [];
  for (let offset = 0; offset + 2 < Math.min(buffer.length, DATA_LINEAR_BASE); offset += 1) {
    if (buffer[offset] !== 0xe8) continue;
    const displacement = buffer.readInt16LE(offset + 1);
    const segmentBase = offset & ~0xffff;
    const resolved = segmentBase + ((offset + 3 + displacement) & 0xffff);
    if (resolved === target) callers.push(offset);
  }
  return callers;
}

function rejectedSideOfTail(buffer, target) {
  // cmp al,side / jz +4 / mov dx,'Y' / retf / mov dx,'N' / retf
  const expected = (side) => Buffer.from([0x3c, side, 0x74, 0x04, 0xba, 0x59, 0x00, 0xcb, 0xba, 0x4e, 0x00, 0xcb]);
  for (const side of [1, 2]) {
    if (buffer.subarray(target, target + 12).equals(expected(side))) return side;
  }
  throw new Error(`1000:${hex(target & 0xffff)}: unexpected target-side filter tail`);
}

function parseTargetSideFilter(buffer, dispatchTable) {
  const entries = [];
  let cursor = TARGET_SIDE_VALIDATOR;
  for (let index = 0; index < 64; index += 1) {
    if (buffer.subarray(cursor, cursor + TARGET_SIDE_TAIL.length).equals(TARGET_SIDE_TAIL)) break;
    if (buffer[cursor] !== 0x81 || buffer[cursor + 1] !== 0xfb) {
      throw new Error(`1000:${hex(cursor & 0xffff)}: target-side filter entry is not cmp bx,imm16`);
    }
    const address = cursor;
    const actionCode = decodeCode(buffer.readUInt16LE(cursor + 2));
    cursor += 4;
    let target;
    if (buffer[cursor] === 0x75 && buffer[cursor + 1] === 0x03 && buffer[cursor + 2] === 0xe9) {
      target = cursor + 5 + buffer.readInt16LE(cursor + 3);
      cursor += 5;
    } else if (buffer[cursor] === 0x74) {
      target = cursor + 2 + buffer.readInt8(cursor + 1);
      cursor += 2;
    } else {
      throw new Error(`1000:${hex(cursor & 0xffff)}: target-side filter comparison has no branch`);
    }
    entries.push({ address: `1000:${hex(address & 0xffff)}`, actionCode, rejectsSide: rejectedSideOfTail(buffer, target) });
  }
  for (const side of [1, 2]) {
    const codes = entries.filter((entry) => entry.rejectsSide === side).map((entry) => entry.actionCode);
    if (codes.join(",") !== EXPECTED_TARGET_SIDE_FILTER[side].join(",")) {
      throw new Error(`target-side filter rejecting side ${side} differs from the recovered runtime: ${codes.join(" ")}`);
    }
  }
  // `IA` must stay a lone typo-shaped entry: no other cmp/mov immediate in module 29 uses it.
  const iaImmediates = [];
  for (let offset = 0; offset + 4 <= DATA_LINEAR_BASE; offset += 1) {
    const isCmpRegister = buffer[offset] === 0x81 && (buffer[offset + 1] & 0xf8) === 0xf8
      && buffer.readUInt16LE(offset + 2) === 0x4149;
    const isAccumulatorOrMov = [0x3d, 0xb8, 0xb9, 0xba, 0xbb].includes(buffer[offset])
      && buffer.readUInt16LE(offset + 1) === 0x4149;
    if (isCmpRegister || isAccumulatorOrMov) iaImmediates.push(offset);
  }
  if (iaImmediates.length !== 1 || iaImmediates[0] !== 0x18df7) {
    throw new Error(`expected the IA immediate only at 1000:8DF7, found ${iaImmediates.map((offset) => hex(offset, 5)).join(",")}`);
  }
  const dispatchCodes = dispatchTable.map((entry) => entry.actionCode);
  const listed = new Set(entries.map((entry) => entry.actionCode));
  const listedDispatch = (side) => entries
    .filter((entry) => entry.rejectsSide === side && dispatchCodes.includes(entry.actionCode))
    .map((entry) => entry.actionCode);
  const unlisted = dispatchCodes.filter((code) => !listed.has(code));
  const anyOccupiedSide = unlisted.filter((code) => !VALIDATOR_BYPASS_CODES.includes(code));
  if (anyOccupiedSide.join(",") !== "1V,2V,3V,3D") {
    throw new Error(`unexpected dispatch codes accepted on any side: ${anyOccupiedSide.join(",")}`);
  }
  return {
    validator: "1000:8D94",
    farAddress: "18B6:0234",
    callSite: "0000:7725, reached from the 0000:76DC target loop only after 0000:785E (range-map byte nonzero) and 0000:7890 (side-map byte DS:0024 nonzero) accept the cursor cell",
    acceptance: "BX is the action word and AL the cursor cell's side-map byte; DX='N' rejects the cell, DX='Y' accepts it",
    enemyOnly: listedDispatch(1),
    allyOnly: listedDispatch(2),
    anyOccupiedSide,
    anyOccupiedSideNote: "dispatch codes that reach the generic target loop but are absent from the filter: any occupied cell inside the selection range is accepted, including side 1 allies and the caster's own cell (the mode 0 technique build 1000:40C2 keeps the origin nonzero). 3D is the only one with a normal player producer; 1V/2V/3V reach this loop only through the debug technique test (3V's normal producer is the 魔弓兵 shooting branch, which does not use this loop)",
    bypassesValidator: VALIDATOR_BYPASS_CODES.filter((code) => dispatchCodes.includes(code)),
    bypassNote: "0000:75FA..762F sends 1C..4C and OJ to 0000:76B0 (caster-centred, no target selection) and 1K/2K to the construction route 0000:76C0",
    nonDispatchEntries: entries
      .filter((entry) => !dispatchCodes.includes(entry.actionCode))
      .map((entry) => ({ ...entry, note: "not one of the 36 DS:52A2 dispatch codes and not used as an immediate anywhere else in module 29; it sits where 3D would complete the 1D/2D stomp pair, so 3D falls through to the accept tail" })),
    entries,
  };
}

function nativeTechniqueRules(targetGroups) {
  return {
    costModel: {
      resourceCost: "no MP or consumable-cost field was found in the player technique commit chain",
      successfulCommit: "sets bit 7 (0x80) in the acting unit's map-cell byte",
      cancellation: "restores the pre-action cell/position and does not set the action-spent bit",
      seal: "SN/禁咒 writes 8003h to state +16h; its high bit blocks entry to 技術",
    },
    targetGroups,
    families: {
      L: {
        visibleName: "落雷",
        shape: "diamond/Manhattan area around the selected cell",
        tiers: [
          { code: "1L", selectionRadius: 4, effectRadius: 3, damageByRangeValue: { 1: 20, 2: 35, 3: 50 }, experienceBase: 8, experienceRandom: [0, 1] },
          { code: "2L", selectionRadius: 5, effectRadius: 4, damageByRangeValue: { 1: 15, 2: 30, 3: 45, 4: 60 }, experienceBase: 10, experienceRandom: [0, 1] },
          { code: "3L", selectionRadius: 6, effectRadius: 4, damageByRangeValue: { 1: 45, 2: 60, 3: 75, 4: 90 }, experienceBase: 12, experienceRandom: [0, 2] },
          { code: "4L", selectionRadius: 7, effectRadius: 5, damageByRangeValue: { 1: 30, 2: 50, 3: 70, 4: 90, 5: 110 }, experienceBase: 15, experienceRandom: [0, 2] },
        ],
        centerRule: "the origin has the highest range-map value, so damage is strongest at the center",
        defenseMagic: "state +0C bit15 prevents damage; every affected enemy then has +0C cleared, making 防魔 a one-cast shield",
        experience: "the 1000:7166 inner effect returns all kill rewards in CX; each CB0B/CB28/CB45/CB62 outer wrapper then unconditionally adds tier base + randomBelow(2/2/3/3), and 0000:72FF commits the total through 1000:8CDD",
      },
      F: {
        visibleName: "炎暴",
        shape: "single selected enemy",
        tiers: [
          { code: "1F", percentMaxLife: 18, damageCap: 108, experienceBase: 8, experienceRandom: [0, 1] },
          { code: "2F", percentMaxLife: 26, damageCap: 156, experienceBase: 10, experienceRandom: [0, 1] },
          { code: "3F", percentMaxLife: 32, damageCap: 192, experienceBase: 12, experienceRandom: [0, 2] },
          { code: "4F", percentMaxLife: 44, damageCap: 270, experienceBase: 15, experienceRandom: [0, 2] },
        ],
        formula: "damage = min(currentLife, damageCap, floor(maxLife * percentMaxLife / 100))",
        defenseMagic: "blocked and consumed, like lightning: the effect loop 1000:62B6 calls 0000:64D6 once per damage point, and each call goes through 0000:783D, which reloads the target and returns without decrementing while +0C bit15 is set; after the effect returns, 0000:CB9F calls 0000:CFFB, which writes 0 to the target's +0C through 18B6:016F (1000:8CCF)",
        defenseMagicCorrection: "2026-10-02: replaces the earlier reading that the fire damage loop does not test +0C",
        experience: "kill reward + tier base + tier random",
      },
      C: {
        visibleName: "冰雪",
        shape: "area displacement; no life damage",
        centerMode: "actor position",
        playerRouting: {
          actionCodes: ["1C", "2C", "3C", "4C"],
          branch: "0000:75FA..7620 bypasses the generic target-cell selection path",
          centerWrite: "0000:76B0 copies the acting cell DS:1F16 to effect center DS:77C1 before calling the tier handler",
          dispatchRadiusBoundary: "the raw 2/3/3/4 third words remain in DS:52A2, but this player route does not consume them as selectable distances",
        },
        tiers: [
          { code: "1C", dispatchSelectionWord: 2, effectRadius: 3, experienceBase: 8, experienceRandom: [0, 1] },
          { code: "2C", dispatchSelectionWord: 3, effectRadius: 4, experienceBase: 10, experienceRandom: [0, 1] },
          { code: "3C", dispatchSelectionWord: 3, effectRadius: 5, experienceBase: 12, experienceRandom: [0, 2] },
          { code: "4C", dispatchSelectionWord: 4, effectRadius: 6, experienceBase: 15, experienceRandom: [0, 2] },
        ],
        displacement: "1000:6771 freezes first (1000:69CA), then 1000:67C1 walks the rings R-1 down to 1 (R = the range-map peak, 1000:6814), calling the scan 1000:6835 six times per ring. Each scan draws the cells equal to the ring and calls the push 1000:68CA for every other-side unit on a cell greater than the ring, so the value-1 outer ring is never pushed and inner rings move first. The push tries offsets +50, -50, -1, +1 in that order and takes the first cell that is not movement rule 99 for the unit, holds a strictly lower range value (1000:6974, unsigned) and is empty; it then zeroes the landing cell's range value (1000:69B6), so a unit moves at most one cell and never leaves the effect. A unit that fails is retried in later scans. Guarded, 1P/2P/3P and scene-37 (DS:2E77=25h) side-2 units never move; the freeze loop does not read the ice array, so an already frozen unit is frozen again and pushed (2026-12-02: replaces 'zero is allowed, so an outer-ring value 1 target may move outside the effect')",
        immunity: "defense-magic high bit blocks the effect; 1P/2P/3P boss parts are immune",
        shieldConsumption: "after resolving the area, +0C is cleared for affected enemies",
        experience: "1C: tier base + tier random unless the low byte of the kill total is exactly 4Eh, i.e. practically always, even with no unit in range. 2C..4C: tier base + tier random when at least one other-side unit in the effect area was frozen (unguarded and not 1P/2P/3P), whether or not it was pushed; otherwise 0. Kill rewards are never added (mov cx,ax replaces CX with the roll)",
        experienceSuccessFlag: {
          flag: "DS:68C8",
          reset: "1000:6771 writes 'N' before the effect",
          writers: [
            "1000:6A3A / 1000:6A4A: the freeze loop 1000:69CA..6A4F writes 'Y' for every unguarded, non-1P/2P/3P unit of the other side on a nonzero range cell; it runs before any push",
            "1000:69C1: a successful push writes 'Y'; push candidates (1000:6835 → 68CA → 690B) pass the same guard/boss filter, so a push never sets the flag for a unit that the freeze loop skipped",
          ],
          tierStubs: {
            "1C": "1000:6740 (1674:0000) ends call 6771 / retf without A0 C8 68 (mov al,[68C8]); AL is the low byte of AX = DS:7993, the kill total returned by 0000:63CF at 0000:63F9",
            "2C": "1000:674A (1674:000A) reloads AL from DS:68C8 before retf",
            "3C": "1000:6757 (1674:0017) reloads AL from DS:68C8 before retf",
            "4C": "1000:6764 (1674:0024) reloads AL from DS:68C8 before retf",
          },
          test: "each handler (0000:CCF1/CD10/CD2F/CD4E) returns CX=0 when AL='N' (4Eh), otherwise CX = randomBelow(2/2/3/3) + 8/10/12/15",
          correction: "2026-10-02: replaces 'zero if no unit is successfully displaced'",
        },
      },
      H: {
        visibleName: "治療",
        shape: "single ally",
        tiers: [
          { code: "1H", maxLifePercent: 24, experienceBase: 10, experienceRandom: [0, 1] },
          { code: "2H", maxLifePercent: 36, experienceBase: 12, experienceRandom: [0, 3] },
          { code: "3H", maxLifePercent: 48, experienceBase: 15, experienceRandom: [0, 2] },
        ],
        healFormula: "actualHeal = min(maxLife - currentLife, floor(maxLife * maxLifePercent / 100))",
        experienceFormula: "q = floor(actualHeal * 10 / maxLife); award = random + (q == 0 ? 0 : q + experienceBase); therefore a full-life or sufficiently small heal still receives only the wrapper random term",
      },
      I: {
        visibleName: "回復",
        shape: "same-side area healing",
        tiers: [
          { code: "1I", selectionRadius: 4, effectRadius: 3, healByRangeValue: { 1: 30, 2: 45, 3: 60 }, experienceBase: 8 },
          { code: "2I", selectionRadius: 5, effectRadius: 3, healByRangeValue: { 1: 50, 2: 70, 3: 90 }, experienceBase: 10 },
          { code: "3I", selectionRadius: 6, effectRadius: 4, healByRangeValue: { 1: 35, 2: 60, 3: 85, 4: 110 }, experienceBase: 12 },
        ],
        healFormula: "each ally is capped at maxLife; totalActualHeal sums all real healing",
        experienceFormula: "q = floor(totalActualHeal / 50); if q == 0, return 0; else min(q, 8) + experienceBase + random(0..1)",
      },
      D: {
        visibleNames: { "1D": "龍 踏", "2D": "男 踏", "3D": "女 踏" },
        selectionRadius: 5,
        tiers: [
          { code: "1D", variant: 0, damageBase: 10, damage: "10..19" },
          { code: "2D", variant: 1, damageBase: 15, damage: "15..29" },
          { code: "3D", variant: 2, damageBase: 20, damage: "20..39" },
        ],
        formula: "damage = damageBase + pitRandomBelow(damageBase), independently for every affected unit; current life is reduced with saturation at zero",
        setupPayload20: "the handlers pass CX=20 into the common selected-area preparation record, but the runtime damage consumer does not read it as damage",
        baseArea: {
          origin: "selected target cell",
          rangeMapSeed: 4,
          propagationMode: "ASCII 0 (uniform cost 1, occupancy ignored, terrain movement-rule 99 blocks)",
          result: "origin plus cells reachable in at most three orthogonal steps; propagated values are 4,3,2,1",
        },
        viewportUnion: "after the base area is built, every cell in the current clamped 10x7 battle viewport is overwritten with range-map value 1; cells already marked outside the viewport are not cleared",
        receiverFilter: "scan all 2500 cells in ascending order; require nonzero range-map value, occupied side-map cell, and side equal to the selected target's side",
        playerTargeting: "1D and 2D are in the 1000:8D94 reject-side-1 list, so the player must pick a side 2 cell and only enemy units in the union area are hit. 3D is absent from that list (IA sits at 1000:8DF7), so 女踏 accepts any occupied cell within its selection range, including a side 1 ally or the caster itself; aimed at a side 1 unit it damages every side 1 unit in the union area, normally including the caster, and still returns the fixed 5 experience",
        playerTargetingCorrection: "2026-10-02: replaces 'all three player actions require an enemy target'",
        defenseMagic: "not tested or cleared; attack, defense and terrain-defense stats are not used",
        death: "the common post-effect chain invokes the zero-life unit remover",
        experience: "fixed 5 returned by the handler; kill experience returned by the common effect finalizer is ignored",
        randomCaveat: "the rejection loop guarantees the integer domain 0..damageBase-1, but exact statistical uniformity depends on PIT timing and the shared state byte",
      },
      K: {
        visibleNames: { "1K": "鐵板", "2K": "障礙" },
        selectionRadius: 5,
        playerRoute: {
          branch: "0000:761A..762F recognizes 1K/2K and jumps to the construction-specific 0000:76C0 path instead of the generic technique handler call",
          placement: "build seed 5 with mode M, require a nonzero-range empty destination, then move the engineer to that cell",
          rangeRule: "0000:76C0 builds through 139D:0004 = 1000:39D4, the same builder and mode M as the ordinary 移動 command (0000:7336), with seed 5 instead of the unit's movement: entry costs come from the engineer's terrain profile with 98/99 refused, side 1 cells are passable but not selectable, side 2 cells block, and the enemy-adjacent FFh reservation and conversion (1000:3D6D/3E23/3E3B, 1000:3DC5/3E81) apply, so an empty cell next to an enemy can be chosen but not crossed",
          neighborOrder: [50, -50, 1, -1],
          neighborFilter: "0000:77CD converts each neighboring raw token to its logical terrain slot and skips slot 0",
          mutation: "write the stage-specific sourceToken itself to every accepted orthogonal neighbor; the selected center cell is not written by this player route",
          experience: "none; the construction route spends the action after movement without a casting-experience write",
        },
        sourceTokens: {
          "1K": "raw terrain token copied at battle load from map cell 1266 (x16,y25)",
          "2K": "raw terrain token copied at battle load from map cell 1316 (x16,y26)",
        },
        dormantDispatchRows: {
          "1K": "DS:52A2 still points at wrapper 0000:CAE7 / writer 1000:7C92, which would write sourceToken..sourceToken+4 at linear offsets 0..4",
          "2K": "DS:52A2 still points at wrapper 0000:CAF9 / writer 1000:7CB4, which would write sourceToken..sourceToken+4 at linear offsets 0..4",
          reachability: "the released player construction branch bypasses these generic wrappers, class 5A is in the ordinary AI dispatch group, and no AI technique pool produces 1K/2K",
        },
      },
      OJ: {
        visibleName: "祈禱",
        scope: "scan all 2500 cells; skip empty cells and side 2",
        perUnitChance: "PIT counter bit0 must be 1 (approximately one half per eligible unit)",
        outcomes: [
          { roll: 0, effect: "heal", amount: "5..14, capped at maxLife" },
          { roll: 1, effect: "experience", amount: "5..14 added directly to the affected unit" },
          { roll: 2, effect: "attack up", stateOffset: "+08", value: "8003h" },
          { roll: 3, effect: "defense up", stateOffset: "+0A", value: "8003h" },
        ],
        casterExperience: 0,
      },
      statuses: {
        commonExperience: {
          AD: "10 + random(0..3)", AA: "10 + random(0..3)", FM: "10 + random(0..3)",
          SD: "10 + random(0..3)", SA: "10 + random(0..3)",
          LA: "14 + random(0..3)", IP: "14 + random(0..3)", TR: "14 + random(0..3)", SN: "14 + random(0..3)",
        },
        entries: [
          { code: "AD", name: "防禦提昇", stateOffset: "+0A", write: "8003h" },
          { code: "AA", name: "攻擊提昇", stateOffset: "+08", write: "8003h" },
          { code: "FM", name: "防魔", stateOffset: "+0C", write: "8001h" },
          { code: "SD", name: "防禦下降", stateOffset: "+12", write: "8003h" },
          { code: "SA", name: "攻擊下降", stateOffset: "+10", write: "8003h" },
          { code: "LA", name: "混亂", stateOffset: "+0E", write: "8003h", immunity: ["1P", "2P", "3P"], consumer: "AI loader forces behavior FFh; ordinary classes retreat defensively, while shooting/technique/empress classes perform a PIT-selected movement-only action; manual player selection is not directly blocked" },
          { code: "IP", name: "施毒", stateOffset: "+14", write: "8003h", immunity: ["1P", "2P", "3P"] },
          { code: "SN", name: "禁咒", stateOffset: "+16", write: "8003h", immunity: ["1P"] },
          { code: "TR", name: "破邪", effect: "clear bit15 at +12/+10/+0E, then write 7FFFh to +14/+16" },
        ],
      },
      V: {
        visibility: "present in the 36-entry dispatch table but absent from the 13 player technique menus",
        codes: ["1V", "2V", "3V"],
        behavior: "build a target-to-source line list; apply floor(inputDamage/2) once to each eligible occupied path cell, then apply the same half once more to the selected target at list index 0; every point goes through 0000:783D, so +0C bit15 blocks a cell's growth-phase half, and 1000:6532 then clears +0C on that cell",
        pathIncludesSource: "the walk 1000:7E3B stops at the first cell with no neighbour >= its value; the 魔弓兵 commit 0000:72B7 and the AI shot 1000:1FF1 rebuild the mode 2 map through 139D:0004 = 1000:39D4 without the 1000:4014 source/neighbour clear used for selection (1000:3FA8), so the shooter's cell keeps the seed value and is the last path entry",
        receiverFilter: "0000:644D damages only cells whose side matches the selected target (DS:1EF4 CM/CY), so the shooter and side 1 allies on the path take no damage",
        defenseMagicClear: "1000:6532 reloads every path cell through 0000:5058 and calls 0000:5491 (18B6:016F, +0C := 0) with no side or damage test: every occupied path cell loses 防魔, including the shooter and allies; on empty cells 0000:5058 leaves DS:31B9 on the previously loaded path unit, so no unit off the path is touched",
        correction: "2026-10-02: replaces '+0C is cleared rather than checked' and the earlier reading that only damaged line units lose 防魔",
        selectedTargetQuirk: "selected target damage is 2*floor(inputDamage/2), while other eligible occupied line cells receive floor(inputDamage/2); odd input rolls therefore lose one point at the target",
        inputs: { "1V": 40, "2V": 40, "3V": "caller supplied; 魔弓兵射擊 supplies 50..69" },
      },
    },
    presentationResourceIndex: {
      0: "A.SWF", 1: "C.SWF", 2: "D.SWF", 3: "E.SWF", 4: "MAGIC.SWF", 5: "M_00.SWF", 6: "Y_00.SWF",
      7: "SAY.SWF", 8: "MUSIC.SWF", 9: "NUM.SWF", 10: "CHA.SWF", 11: "BK.SWF", 12: "B.SWF", 13: "UN.SWF",
    },
    confirmedPresentationRecords: {
      "1H": [{ resource: "UN.SWF", record: 61 }, { resource: "E.SWF", record: 36 }, { resource: "MAGIC.SWF", record: 0 }],
      "2H": [{ resource: "MAGIC.SWF", record: 37 }, { resource: "E.SWF", record: 36 }, { resource: "MAGIC.SWF", record: 0 }],
      "3H": [{ resource: "MAGIC.SWF", record: 42 }, { resource: "MAGIC.SWF", record: 41 }, { resource: "E.SWF", record: 36 }, { resource: "MAGIC.SWF", record: 0 }],
      "1I-3I-common": [{ resource: "MAGIC.SWF", record: 20 }, { resource: "E.SWF", record: 36 }],
      "1F": [{ resource: "MAGIC.SWF", record: 22 }, { resource: "MAGIC.SWF", record: 83 }],
      "2F": [{ resource: "MAGIC.SWF", record: 23 }, { resource: "MAGIC.SWF", record: 83 }],
      "3F": [{ resource: "MAGIC.SWF", record: 27 }, { resource: "MAGIC.SWF", record: 83 }],
      "4F": [{ resource: "MAGIC.SWF", record: 30 }, { resource: "MAGIC.SWF", record: 83 }, { resource: "MAGIC.SWF", record: 28 }, { resource: "E.SWF", record: 51 }, { resource: "MAGIC.SWF", record: 29 }],
      "1L": [{ resource: "MAGIC.SWF", record: 8 }, { resource: "E.SWF", record: 43 }, { resource: "MAGIC.SWF", record: 31 }],
      "2L": [{ resource: "MAGIC.SWF", record: 47 }, { resource: "E.SWF", record: 63 }, { resource: "MAGIC.SWF", record: 48 }, { resource: "E.SWF", record: 41 }, { resource: "MAGIC.SWF", record: 24 }],
      "3L": [{ resource: "MAGIC.SWF", record: 3 }, { resource: "E.SWF", record: 41 }, { resource: "MAGIC.SWF", record: 4 }, { resource: "E.SWF", record: 9 }, { resource: "MAGIC.SWF", record: 25 }],
      "4L": [{ resource: "MAGIC.SWF", record: 39 }, { resource: "E.SWF", record: 43 }, { resource: "MAGIC.SWF", record: 40 }, { resource: "MAGIC.SWF", record: 26 }],
      "1C-4C-common": [{ resource: "MAGIC.SWF", record: 10 }, { resource: "UN.SWF", record: 50 }],
      "1D": [{ resource: "MAGIC.SWF", record: 82 }, { resource: "MAGIC.SWF", record: 50, whenTargetSide: 1 }, { resource: "MAGIC.SWF", record: 49, whenTargetSide: 2 }],
      "2D": [{ resource: "MAGIC.SWF", record: 82 }, { resource: "MAGIC.SWF", record: 52, whenTargetSide: 1 }, { resource: "MAGIC.SWF", record: 51, whenTargetSide: 2 }],
      "3D": [{ resource: "MAGIC.SWF", record: 82 }, { resource: "MAGIC.SWF", record: 54, whenTargetSide: 1 }, { resource: "MAGIC.SWF", record: 53, whenTargetSide: 2 }],
      "1V-3V-common": [{ resource: "UN.SWF", record: 60 }, { resource: "MAGIC.SWF", record: 83 }],
    },
  };
}

function shootingRules(descriptorsByCode) {
  return {
    menuLabel: "射擊",
    commitFunction: "0000:719B",
    minimumManhattanRange: 2,
    minimumRuleEvidence: "range mode 2, followed by clearing the source cell and its four orthogonal neighbors",
    classes: [
      { classCode: "3A", descriptorMatches: descriptorsByCode.get("3A") ?? [], maximumRange: 5, damage: "30..49 to selected target", experience: "kill reward + 8 flat (0000:7290 has no add cx,ax, so the DX=4 roll is discarded; CX still holds the death-scan total from 1747:000C+7A)" },
      { classCode: "0I", descriptorMatches: descriptorsByCode.get("0I") ?? [], maximumRange: 8, damage: "70..89 to selected target", experience: "kill reward + 13 flat (0000:72B0, same shape as 3A, discarding the DX=5 roll)" },
      { classCode: "1I", descriptorMatches: descriptorsByCode.get("1I") ?? [], maximumRange: 6, damage: "roll 50..69; selected target receives 2*floor(roll/2)=50..68, while other eligible occupied line cells receive floor(roll/2)=25..34", experience: "kill reward + 26..30 (3V handler 0000:CCA4 returns kill + randomBelow(5) + 13; 0000:72DC adds a second 13)" },
    ],
    swiftDragonEvasion: {
      targetClassCode: "0E",
      descriptorMatches: descriptorsByCode.get("0E") ?? [],
      rule: "PIT port bit0=1 bypasses normal shooting damage; player uses no-damage UN/60 common-shot impact while AI uses no-damage UN/62 + E/38 ordinary-hit presentation",
      appliesTo: ["player shooting", "AI shooting"],
      probabilityWording: "50% candidate from the sampled bit; exact empirical distribution depends on PIT timing",
      evidence: ["0000:722B", "1000:1F7B"],
      machinePresentationEvidence: "reverse/parsed/native/shooting-presentations.json",
    },
    cancellation: "restores the pre-action cell; only success sets action bit 0x80",
  };
}

async function terrainConstructionTokens(battleTemplates, battleDirectory) {
  const stages = [];
  for (const stage of battleTemplates.stages ?? []) {
    const record = String(stage.bRecord).padStart(4, "0");
    const buffer = await readFile(path.join(battleDirectory, record, "00.raw"));
    if (buffer.length !== 8506) throw new Error(`B/${record}/00.raw: expected 8506 bytes`);
    stages.push({
      stage: stage.stage,
      bRecord: stage.bRecord,
      ironPlateSourceToken: buffer[256 + 0x4f2],
      obstacleSourceToken: buffer[256 + 0x524],
    });
  }
  return {
    sourceCells: {
      ironPlate: { linearCell: 0x4f2, x: 16, y: 25 },
      obstacle: { linearCell: 0x524, x: 16, y: 26 },
    },
    stages,
  };
}

async function extract(runtimePath, descriptorPath, battleTemplatePath, battleDirectory, outputPath) {
  const [buffer, descriptors, battleTemplates] = await Promise.all([
    readFile(runtimePath),
    readFile(descriptorPath, "utf8").then(JSON.parse),
    readFile(battleTemplatePath, "utf8").then(JSON.parse),
  ]);
  const descriptorsByCode = descriptorIndex(descriptors);
  const classMenus = parseClassMenus(buffer, descriptorsByCode);
  const menuClassifier = parseMenuClassifier(buffer, descriptorsByCode);
  const directTechnique = halfDragonDirectTechnique(
    buffer,
    menuClassifier.technique.classCodes,
    classMenus.map((entry) => entry.classCode),
  );
  const dispatchTable = parseDispatchTable(buffer);
  const targetGroups = parseTargetSideFilter(buffer, dispatchTable);
  const menuCodes = new Set(classMenus.flatMap((entry) => entry.tiers.flatMap((tier) => tier.entries.map((item) => item.actionCode))));
  const dispatchCodes = new Set(dispatchTable.map((entry) => entry.actionCode));
  for (const code of menuCodes) if (!dispatchCodes.has(code)) throw new Error(`${code}: menu action is absent from dispatch table`);
  const vHandlers = Object.fromEntries(dispatchTable
    .filter((entry) => ["1V", "2V", "3V"].includes(entry.actionCode))
    .map((entry) => {
      const target = Number.parseInt(entry.handler.split(":")[1], 16);
      return [entry.actionCode, {
        handler: entry.handler,
        directNearCallers: directNearCallers(buffer, target).map((offset) => `0000:${hex(offset)}`),
      }];
    }));
  if (vHandlers["1V"].directNearCallers.length !== 0
    || vHandlers["2V"].directNearCallers.length !== 0
    || vHandlers["3V"].directNearCallers.join(",") !== "0000:72D3") {
    throw new Error("1V/2V/3V direct-caller set differs from the recovered runtime");
  }

  const result = {
    format: "ANGEL2 module 29 shooting and player technique rules",
    evidenceLevel: "C unless a field explicitly says unresolved/inference",
    source: runtimePath,
    sourceBytes: buffer.length,
    sourceSha256: sha256(buffer),
    unitDescriptors: descriptorPath,
    battleTemplates: battleTemplatePath,
    addressModel: { dataSegment: hex(DATA_SEGMENT), dataLinearBase: DATA_LINEAR_BASE, code1000FileBase: 0x10000 },
    actionMenuLabels: {
      basic: ["移動", "攻擊", "休息"],
      ranged: ["移動", "攻擊", "射擊", "休息"],
      technique: ["移動", "攻擊", "技術", "休息"],
      cancelCode: "X",
    },
    shooting: shootingRules(descriptorsByCode),
    actionMenuClassifier: {
      recordFormat: "inline cmp/je chains; the matching menu is chosen before any table lookup",
      groups: menuClassifier,
      boundary: "the technique chain holds 14 classes while DS:41CE holds 13; 1N reaches 技術 through a dedicated handler instead of a tier table",
    },
    techniqueMenu: {
      classTable: `${hex(DATA_SEGMENT)}:${hex(CLASS_MENU_TABLE)}`,
      tierSelector: "DS:524C minus one, clamped to 0..2",
      classes: classMenus,
      uniqueVisibleActionCodes: [...menuCodes].sort(),
      directHandlerClasses: [directTechnique],
    },
    dispatchTable: {
      address: `${hex(DATA_SEGMENT)}:${hex(SPECIAL_DISPATCH_TABLE)}`,
      recordFormat: "actionCode:u16, nearHandler:u16, selectionRadius:u16; FFFFh sentinel",
      entries: dispatchTable,
      codesAbsentFromPlayerMenus: dispatchTable.map((entry) => entry.actionCode).filter((code) => !menuCodes.has(code)),
      vReachability: {
        handlers: vHandlers,
        playerMenuProducer: null,
        releasedDirectProducer: "only 3V has a direct caller, 0000:72D3 in the 魔弓兵 shooting branch",
        boundary: "1V and 2V remain dormant dispatch-table compatibility entries unless corrupted/external state injects their action words",
      },
    },
    rules: nativeTechniqueRules(targetGroups),
    terrainConstructionTokens: await terrainConstructionTokens(battleTemplates, battleDirectory),
    verifiedCodeSignatures: validateCodeSignatures(buffer),
    evidenceLogs: [
      "reverse/logs/module29-skill-menu-context.log",
      "reverse/logs/module29-special-effect-context.log",
      "reverse/logs/module29-special-presentation-effects.log",
      "reverse/logs/module29-ice-knockback-context.log",
      "reverse/logs/module29-prayer-5928-context.log",
      "reverse/logs/module29-lightning-xp-720d-context.log",
      "reverse/logs/module29-load-special-terrain-token-context.log",
    ],
  };

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`extracted ${classMenus.length} technique classes, ${dispatchTable.length} dispatch entries and ${result.verifiedCodeSignatures.length} signatures to ${outputPath}`);
}

function usage() {
  return "usage: angel2-technique-rules.mjs --extract RUNTIME.bin UNIT-DESCRIPTORS.json BATTLE-TEMPLATES.json DECODED-B-DIR OUTPUT.json";
}

async function main() {
  const [mode, runtimePath, descriptorPath, battleTemplatePath, battleDirectory, outputPath] = process.argv.slice(2);
  if (mode !== "--extract" || outputPath === undefined) throw new Error(usage());
  await extract(runtimePath, descriptorPath, battleTemplatePath, battleDirectory, outputPath);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

export { extract, parseClassMenus, parseDispatchTable };
