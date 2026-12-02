import { describe, expect, it } from "vitest";

import {
  NOTICE_AUTHORITY,
  noticeAnalyzerInputSchema,
  enforceNoticeSourceState,
  noticeSubmitBlockReason,
  parseNoticeAnalyzerModelText,
} from "./notice-analyzer";

describe("notice analyzer contracts", () => {
  it("requires a concrete jurisdiction detail outside the federal lane", () => {
    const parsed = noticeAnalyzerInputSchema.safeParse({
      noticeText: "This is a sufficiently long sample notice used only to validate the input contract.",
      jurisdictionType: "state",
      jurisdictionDetail: "",
    });

    expect(parsed.success).toBe(false);
  });

  it("requires the user to choose a jurisdiction and a valid date", () => {
    const base = {
      noticeText: "This is a sufficiently long sample notice used only to validate the input contract.",
      jurisdictionType: "",
      jurisdictionDetail: "",
      receivedDate: "",
    };
    expect(noticeAnalyzerInputSchema.safeParse(base).success).toBe(false);
    expect(noticeAnalyzerInputSchema.safeParse({ ...base, jurisdictionType: "federal", receivedDate: "2026-02-30" }).success).toBe(false);
    expect(noticeAnalyzerInputSchema.safeParse({ ...base, jurisdictionType: "state", jurisdictionDetail: "Pennsylvania", receivedDate: "2026-10-13" }).success).toBe(true);
  });

  it("never upgrades claims in a notice into verified law", () => {
    const result = enforceNoticeSourceState({
      plainWordsExplanation: "The sender sent you a letter. It asks you to reply by October 20.",
      criticalDeadlines: [{ date: "2026-10-20", label: "Sender requests response", urgency: "soon", evidence: "Respond by 10/20", needsVerification: false }],
      obligations: [{ action: "Reply", claimedBy: "Sender", evidence: "Reply required", needsVerification: false }],
      nextSteps: [{ action: "Check the reply date against the official rules.", timing: "October 20, 2026", needsVerification: false }],
      questionsForCounsel: [], uncertainties: [],
    });
    expect(result.criticalDeadlines[0]?.needsVerification).toBe(true);
    expect(result.obligations[0]?.needsVerification).toBe(true);
    expect(result.nextSteps[0]?.needsVerification).toBe(true);
  });

  it("accepts valid source-bound structured output", () => {
    const parsed = parseNoticeAnalyzerModelText(`\n\n\`\`\`json\n{
      "plainWordsExplanation": "This is a letter from the agency. It says you must send a written answer by October 20, 2026. The letter does not say which rule makes that date final.",
      "criticalDeadlines": [{
        "date": "October 20, 2026",
        "label": "Written response requested",
        "urgency": "soon",
        "evidence": "A written response is requested by October 20, 2026.",
        "needsVerification": true
      }],
      "obligations": [],
      "nextSteps": [{
        "action": "Check the October 20 date against the official rules of the issuing agency before you rely on it.",
        "timing": "October 20, 2026",
        "needsVerification": true
      }],
      "questionsForCounsel": ["Is the stated response date legally controlling in this jurisdiction?"],
      "uncertainties": ["The notice alone does not establish the governing response rule."]
    }\n\`\`\``);

    expect(parsed.criticalDeadlines).toHaveLength(1);
    expect(parsed.criticalDeadlines[0]?.needsVerification).toBe(true);
    expect(NOTICE_AUTHORITY.status).toBe("NON-AUTHORIZING");
    expect(NOTICE_AUTHORITY.statement).toBe("GOVERNING LAW IS THE AUTHORITY");
  });

  it("fails closed on malformed model output instead of inventing a fallback", () => {
    expect(() => parseNoticeAnalyzerModelText("Here is your answer: no structured result."))
      .toThrow(/JSON object/i);
  });
});

describe("plain words and next steps output contract", () => {
  const validOutput = {
    plainWordsExplanation:
      "This is a letter from your landlord. It says you owe $1,200 in rent. It says you must pay or move out in 10 days. The letter does not say which law lets the landlord do this.",
    criticalDeadlines: [
      {
        date: "in 10 days",
        label: "Pay or vacate",
        urgency: "critical",
        evidence: "Pay $1,200 within 10 days or vacate.",
        needsVerification: true,
      },
    ],
    obligations: [
      { action: "Pay $1,200 rent", claimedBy: "Landlord LLC", evidence: "Pay $1,200", needsVerification: true },
    ],
    nextSteps: [
      {
        action: "Check the 10-day period against the official court rules for your area before you treat it as final.",
        timing: "in 10 days",
        needsVerification: true,
      },
      {
        action: "Keep this letter and your rent receipts together to show a qualified lawyer.",
        timing: null,
        needsVerification: true,
      },
    ],
    questionsForCounsel: ["Is a 10-day notice valid where I live?"],
    uncertainties: ["The notice does not state how it was delivered."],
  };

  it("requires the plain-words explanation and the next steps, with content", () => {
    const parsed = parseNoticeAnalyzerModelText(JSON.stringify(validOutput));
    expect(parsed.plainWordsExplanation).toContain("letter from your landlord");
    expect(parsed.nextSteps).toHaveLength(2);
    expect(parsed.nextSteps[0]?.action).toMatch(/Check the 10-day period/);
  });

  it("rejects model output missing the plain-words explanation", () => {
    const { plainWordsExplanation: _omitted, ...withoutPlainWords } = validOutput;
    expect(() => parseNoticeAnalyzerModelText(JSON.stringify(withoutPlainWords))).toThrow();
  });

  it("rejects model output missing the next steps", () => {
    const { nextSteps: _omitted, ...withoutNextSteps } = validOutput;
    expect(() => parseNoticeAnalyzerModelText(JSON.stringify(withoutNextSteps))).toThrow();
  });

  it("rejects an empty plain-words explanation and an empty next-steps list", () => {
    expect(() => parseNoticeAnalyzerModelText(JSON.stringify({ ...validOutput, plainWordsExplanation: "   " }))).toThrow();
    expect(() => parseNoticeAnalyzerModelText(JSON.stringify({ ...validOutput, nextSteps: [] }))).toThrow();
  });
});

describe("notice submit gate", () => {
  const ready = { filePending: false, scanRejected: false, consent: true };

  it("allows submission only when nothing blocks it", () => {
    expect(noticeSubmitBlockReason(ready)).toBeNull();
  });

  it("blocks while a document is still being read", () => {
    expect(noticeSubmitBlockReason({ ...ready, filePending: true })).toMatch(/Finish reading/);
  });

  it("blocks after a rejected scan even when consent is given", () => {
    expect(noticeSubmitBlockReason({ ...ready, scanRejected: true })).toMatch(/last scan was unreadable/);
  });

  it("reports the rejected scan before missing consent", () => {
    expect(noticeSubmitBlockReason({ ...ready, scanRejected: true, consent: false })).toMatch(/last scan was unreadable/);
  });

  it("still requires consent once the rejection is cleared", () => {
    expect(noticeSubmitBlockReason({ ...ready, consent: false })).toMatch(/Consent/);
  });
});
