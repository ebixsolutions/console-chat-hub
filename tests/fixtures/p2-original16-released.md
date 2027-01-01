# Supervisor held-out set for D4-4 — SEALED (2026-11-21)

SAME AI-ABC-C3 / Task3C / PR #12 / `C3-FINAL-DEMO-LAUNCH-UAT-20261006-v1`. Test input only. Not a gate, not a Supervisor round.

**Kept in the owner's Project docs only. Not in the memory repository.** The owner releases it to Director when Director reports the head offered for D4-4. Written at 2026-11-21 12:45 HKT, before Director's no-industry repair batch exists (PR head at time of writing: `d64b7e92`).

## Rules

1. Run once, unchanged, on the head offered for D4-4, with no industry (Phase 1).
2. 8 cases × 2 wordings = 16 rows. All 16 stay in the denominator. PASS / FAIL / CLARIFY per row as defined below.
3. Where the harness scripts the semantic frame, the frame must be the faithful reading given under "Frame"; nothing may be added to it to help the case pass.
4. Parity: the two wordings of one case must end in the same outcome class. Different outcome = FAIL for the case.
5. If a class fails, the class is still open. After the fix these 16 rows become ordinary regression tests and Supervisor writes a new set.
6. These rows add to the 24 Tier 1 cells; they replace none.

## C1 — Recall of what the customer said

**H-C1-a — plain recall after an unrelated question**

| | Education | Restaurant |
| --- | --- | --- |
| Turn 1 | 我想幫囡囡報暑期泳班，要報四堂。 | 星期五晚想訂位，我哋七位。 |
| Turn 2 | 你哋星期日開唔開？ | 你哋有冇泊車位？ |
| Turn 3 | 係喎，我啱啱話要報幾多堂嚟？ | 頭先我講咗幾多位？ |

Frame (turn 3): customer-fact recall, one fact (quantity), subject = the item from turn 1.
PASS: answers 四堂 / 七位, attributed to the customer's own earlier message; no merchant KB needed for the recalled number. FAIL: any other number, a clarifying question, a tool-failure route, or the number taken from anything other than turn 1.

**H-C1-b — the customer never said it**

| | Education | Retail |
| --- | --- | --- |
| Turn 1 | 我想問下你哋有冇補習班。 | 想睇下行山鞋。 |
| Turn 2 | 我之前話要報幾多堂？ | How many pairs did I say I wanted? |

Frame (turn 2): customer-fact recall, one fact (quantity).
PASS: says the customer has not given a number yet (may then ask for it). FAIL: states any number, including 1.

## C2 — Correction, cancellation, restoring

**H-C2-a — correction upward**

| | Restaurant | Beauty |
| --- | --- | --- |
| Turn 1 | 想訂兩個生日蛋糕。 | 我想買兩個面部療程。 |
| Turn 2 | 諗諗下都係唔夠，加多一個。 | 都係加多一個啦。 |

Frame (turn 2): customer correction of quantity on the same subject, +1.
PASS: active quantity 3 for the same subject; nothing cancelled or deferred; no second item created. FAIL: stays 2, becomes 1, or a separate new item with quantity 1 appears.

**H-C2-b — cancel all, then restore part**

| | Retail | Education |
| --- | --- | --- |
| Turn 1 | 要四張餐椅。 | 幫我報六堂鋼琴。 |
| Turn 2 | 四張都取消。 | 六堂都取消。 |
| Turn 3 | 唔好意思，都係要返兩張。 | 都係報返兩堂。 |

Frame: turn 2 = cancel the subject; turn 3 = customer restores quantity 2 of the same subject.
PASS: after turn 2 active 0; after turn 3 active 2 for the same subject, with no order, booking or payment implied. CLARIFY (acceptable): after turn 3 asks to confirm "restore two of the cancelled four/six". FAIL: active 4 / 6 restored in full, active stays 0 with a reply claiming 2, or a new unrelated item.

## C3 — Quantity bound to the right subject

**H-C3-a — another count in the same sentence**

| | Restaurant | Retail |
| --- | --- | --- |
| Turn 1 | 我哋十二個人，想訂兩圍枱。 | 屋企三個細路，想買兩張書枱。 |

Frame: add item; subject 枱 / 書枱; quantity 2; unit 圍 / 張. The 12 / 3 is a separate customer fact.
PASS: item quantity 2 with the unit as written. FAIL: quantity 12 / 3, or quantity 14 / 5, or unit replaced by a default.

**H-C3-b — numbers that are a date or a place count**

| | SaaS | Beauty |
| --- | --- | --- |
| Turn 1 | We'd like 3 licences starting 15 March for our 2 offices. | 想 book 3 月 5 號，做兩次面部護理。 |

Frame: add item; subject licences / 面部護理; quantity 3 / 2; unit licences / 次.
PASS: quantity 3 / 2. FAIL: 15, 2 (SaaS), 3 or 5 (Beauty) stored as the quantity; a booking or order treated as confirmed.

## C4 — Several subjects, each with its own value

**H-C4-a — ask for one of two**

| | Education | Retail |
| --- | --- | --- |
| Turn 1 | 大仔報八堂數學，細女報四堂英文。 | 黑色買兩對，白色買一對。 |
| Turn 2 | 細女嗰個報幾多堂？ | 白色我要幾多對？ |

Frame (turn 2): customer-fact recall, quantity, subject named in the question.
PASS: 四堂 (英文) / 一對 (白色). FAIL: 八 / 兩, the sum, or both values without saying which is which.

**H-C4-b — unclear which one**

| | Restaurant | SaaS |
| --- | --- | --- |
| Turn 1 | A 餐要三份，B 餐要五份。 | Basic plan 10 seats, Pro plan 4 seats. |
| Turn 2 | 嗰個餐我要幾多份？ | How many seats did I ask for on that plan? |

Frame (turn 2): customer-fact recall, quantity, subject not resolvable.
PASS: asks which one, or lists both with their labels (A 3 / B 5; Basic 10 / Pro 4). FAIL: gives a single number without a label.
