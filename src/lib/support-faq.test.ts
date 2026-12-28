import { test } from "node:test";
import { equal, ok } from "node:assert/strict";
import { SUPPORT_FAQ, supportFaqJsonLd } from "./support-faq";

const REQUESTED_QUESTIONS = [
  "How do I add Royal Coins?",
  "How do I withdraw my Royal Coins?",
  "Why do I need to add my Game UID and in-game name?",
  "How do I join a tournament?",
  "How do I create a challenge?",
  "How do I redeem a code?",
  "How do referrals work?",
  "How do I change my password?",
  "Why was I logged out?",
];

test("support FAQ includes every requested question", () => {
  const questions = SUPPORT_FAQ.map((item) => item.question);
  for (const question of REQUESTED_QUESTIONS) {
    ok(questions.includes(question), `missing FAQ question: ${question}`);
  }
  ok(SUPPORT_FAQ.length > REQUESTED_QUESTIONS.length, "expected extra helpful questions");
});

test("support FAQ items have unique ids and real answers", () => {
  const ids = SUPPORT_FAQ.map((item) => item.id);
  equal(new Set(ids).size, ids.length);
  for (const item of SUPPORT_FAQ) {
    ok(/^[a-z0-9-]+$/.test(item.id), `bad id: ${item.id}`);
    ok(item.answer.trim().length > 40, `answer too short: ${item.question}`);
  }
});

test("support FAQ JSON-LD matches the visible FAQ", () => {
  const ld = supportFaqJsonLd();
  equal(ld["@type"], "FAQPage");
  equal(ld.mainEntity.length, SUPPORT_FAQ.length);
  equal(ld.mainEntity[0].name, SUPPORT_FAQ[0].question);
  equal(ld.mainEntity[0].acceptedAnswer.text, SUPPORT_FAQ[0].answer);
});
