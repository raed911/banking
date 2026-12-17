import { describe, expect, it, vi } from "vitest";
import { runAssistantLoop, systemPrompt, toClaudeMessages } from "./loop";

const usage = { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const msg = (content: unknown[], stop_reason: string) => ({ id: "m", type: "message", role: "assistant", model: "x", content, stop_reason, usage }) as never;

describe("toClaudeMessages", () => {
  it("starts with the customer, merges consecutive turns and labels staff replies", () => {
    const out = toClaudeMessages([
      { direction: "out", author: "assistant", body: "old" },
      { direction: "in", author: "customer", body: "Salam" },
      { direction: "in", author: "customer", body: "9adech el prix?" },
      { direction: "out", author: "staff", body: "20 DT" },
      { direction: "in", author: "customer", body: "merci" },
    ]);
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(out[0]!.content).toBe("Salam\n9adech el prix?");
    expect(String(out[1]!.content)).toContain("équipe");
  });
});

describe("runAssistantLoop", () => {
  it("runs a tool then returns the answer, adding up tokens", async () => {
    const create = vi.fn()
      .mockResolvedValueOnce(msg([{ type: "tool_use", id: "t1", name: "check_availability", input: { day: "2026-12-10" } }], "tool_use"))
      .mockResolvedValueOnce(msg([{ type: "text", text: "Nhar el khmis 10h wala 14h?" }], "end_turn"));
    const execute = vi.fn().mockResolvedValue({ text: "Free times: 10:00, 14:00" });
    const r = await runAssistantLoop({ client: { beta: { messages: { create } } }, model: "claude-opus-5-5", system: [], messages: [{ role: "user", content: "nheb rendez-vous" }], execute });
    expect(execute).toHaveBeenCalledWith("check_availability", { day: "2026-12-10" });
    expect(r).toMatchObject({ reply: "Nhar el khmis 10h wala 14h?", handoff: null, inputTokens: 200, outputTokens: 40 });
    const second = create.mock.calls[1]![0];
    expect(second.messages.at(-1).content[0]).toMatchObject({ type: "tool_result", tool_use_id: "t1" });
    expect(second.fallbacks).toBe("default");
  });
  it("reports a hand-over and a refusal", async () => {
    const create = vi.fn()
      .mockResolvedValueOnce(msg([{ type: "tool_use", id: "t2", name: "handoff_to_human", input: { reason: "réclamation" } }], "tool_use"))
      .mockResolvedValueOnce(msg([{ type: "text", text: "Un membre de l'équipe vous répond bientôt." }], "end_turn"));
    const r = await runAssistantLoop({ client: { beta: { messages: { create } } }, model: "m", system: [], messages: [{ role: "user", content: "x" }], execute: async () => ({ text: "ok", handoff: true }) });
    expect(r.handoff).toBe("réclamation");
    expect(r.reply).toContain("équipe");
    const refused = await runAssistantLoop({ client: { beta: { messages: { create: vi.fn().mockResolvedValue(msg([], "refusal")) } } }, model: "m", system: [], messages: [{ role: "user", content: "x" }], execute: async () => ({ text: "" }) });
    expect(refused).toMatchObject({ refused: true, reply: null });
  });
  it("a failing tool becomes an error result instead of crashing", async () => {
    const create = vi.fn()
      .mockResolvedValueOnce(msg([{ type: "tool_use", id: "t3", name: "book_appointment", input: {} }], "tool_use"))
      .mockResolvedValueOnce(msg([{ type: "text", text: "Désolé" }], "end_turn"));
    const r = await runAssistantLoop({ client: { beta: { messages: { create } } }, model: "m", system: [], messages: [{ role: "user", content: "x" }], execute: async () => { throw new Error("db down"); } });
    expect(r.reply).toBe("Désolé");
    expect(create.mock.calls[1]![0].messages.at(-1).content[0].is_error).toBe(true);
  });
});

describe("systemPrompt", () => {
  it("contains the business facts and the booking rules only when booking is on", () => {
    expect(systemPrompt({ name: "Salon Y", info: "Brushing 20 DT", tone: "", booking: true, brand: "VAYRO" })).toContain("check_availability");
    const off = systemPrompt({ name: "Salon Y", info: "Brushing 20 DT", tone: "", booking: false, brand: "VAYRO" });
    expect(off).toContain("Brushing 20 DT");
    expect(off).not.toContain("call check_availability");
  });
});

describe("sales behaviour", () => {
  it("offers real-offer and lead tools, and tells the assistant to sell honestly", async () => {
    const { ASSISTANT_TOOLS, systemPrompt } = await import("./loop");
    expect(ASSISTANT_TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(["current_offers", "save_lead", "book_appointment"]));
    const p = systemPrompt({ name: "Salon", info: "x", tone: "", booking: true, brand: "VAYRO" });
    expect(p).toContain("current_offers");
    expect(p).toContain("never invent discounts");
  });
});

describe("unknown questions", () => {
  it("asks the team without stopping the assistant for a missing price", async () => {
    const { ASSISTANT_TOOLS, systemPrompt } = await import("./loop");
    expect(ASSISTANT_TOOLS.map((t) => t.name)).toContain("ask_team");
    const p = systemPrompt({ name: "Salon", info: "x", tone: "", booking: true, brand: "VAYRO" });
    expect(p).toContain("call ask_team");
    expect(p).toContain("NOT a reason to hand over");
  });
});

describe("derja", () => {
  it("asks for Tunisian derja only", async () => {
    const { systemPrompt } = await import("./loop");
    const p = systemPrompt({ name: "Salon", info: "x", tone: "", booking: true, brand: "VAYRO" });
    expect(p).toContain("TUNISIAN Arabic only");
    expect(p).toContain("برشا (not بزاف");
  });

  it("keeps a French word whole and apart inside an Arabic-letter sentence", async () => {
    const { systemPrompt, MIXED_SCRIPT_RULE } = await import("./loop");
    const p = systemPrompt({ name: "Salon", info: "x", tone: "", booking: true, brand: "VAYRO" });
    expect(p).toContain(`- ${MIXED_SCRIPT_RULE}`);
    expect(p).toContain("write that French word whole in Latin letters, with a space on each side: never glue it to Arabic letters or to the Arabic article ال");
    expect(p).toContain("Write «في le rond-point» or «في الروند بوان», never «الرond-point» or «الtunnel».");
  });

  it("never translates proper names", async () => {
    const { systemPrompt, PROPER_NAMES_RULE } = await import("./loop");
    const p = systemPrompt({ name: "Salon", info: "Jardins d'El Menzah (حدائق المنزه)", tone: "", booking: true, brand: "VAYRO" });
    expect(p).toContain(`- ${PROPER_NAMES_RULE}`);
    expect(p).toContain("Never translate proper names (neighbourhoods, streets, shops, brands, people): write them exactly as the business information writes them.");
    expect(p).toContain("If the business information gives an Arabic form of a name, use that form in Arabic sentences");
    expect(p).toContain("«Jardins d'El Menzah» never becomes «جنان المنزه»; its Arabic name is «حدائق المنزه»");
  });
});
