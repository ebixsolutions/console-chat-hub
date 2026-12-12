// Input-first only: scripted transport via existing actual Handler bridge.
const BASE="25dae0210f28f7ba368979e3c3a8e5d1992fb9a9",ID="09";
const CASES=[{"id":"A09:en:sixteen-turn","label":"POS","language":"en","turns":[{"text":"I need display stand units for our reception, east booth, west booth.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"I need display stand units for our reception, east booth, west booth.","type":"general","facts":[]}],"entity":{"name":"display stand","quantity":null,"unit":null,"prior":false}},{"text":"Our reception display stand width limit is 420 mm","language":"en","operation":"UPDATE_ITEM","intent":"customer_context_update","demands":[{"quote":"Our reception display stand width limit is 420 mm","type":"general","facts":[]}],"customerFacts":[{"key":"reception_width_limit","value":"420 mm","evidence":{"version":1,"status":"current","source_quote":"Our reception display stand width limit is 420 mm","subject_quote":"Our reception display stand width limit","predicate_quote":"is","value_quote":"420 mm"}}]},{"text":"Our east booth display stand access requirement is pass through a narrow doorway","language":"en","operation":"UPDATE_ITEM","intent":"customer_context_update","demands":[{"quote":"Our east booth display stand access requirement is pass through a narrow doorway","type":"general","facts":[]}],"customerFacts":[{"key":"east_booth_access_requirement","value":"pass through a narrow doorway","evidence":{"version":1,"status":"current","source_quote":"Our east booth display stand access requirement is pass through a narrow doorway","subject_quote":"Our east booth display stand access requirement","predicate_quote":"is","value_quote":"pass through a narrow doorway"}}]},{"text":"Which published display stand fits our reception limit of 420 mm?","language":"en","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"Which published display stand fits our reception limit of 420 mm?","type":"product","facts":["width","suitability"],"subject":"display stand","evidence":"partial"}],"kb":{"sku":"DS-P3-09","subject":"display stand","content":"DS-P3-09 display stand | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 is 400 mm wide; width alone does not establish suitability."},{"text":"One display stand for reception; One display stand for east booth; One display stand for west booth","language":"en","operation":"UPDATE_ITEM","intent":"scoped allocation","demands":[],"entity":{"name":"display stand","quantity":3,"unit":"unit","prior":true,"scoped":[{"scope":"reception","attribute":"quantity","action":"set","value":1,"unit":"unit","source_text":"One display stand for reception"},{"scope":"east booth","attribute":"quantity","action":"set","value":1,"unit":"unit","source_text":"One display stand for east booth"},{"scope":"west booth","attribute":"quantity","action":"set","value":1,"unit":"unit","source_text":"One display stand for west booth"}]}},{"text":"What are DS-P3-09's features and load limit? Is it suitable for our reception?","language":"en","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"What are DS-P3-09's features and load limit?","type":"product","facts":["features","load"],"subject":"DS-P3-09","evidence":"supported"},{"quote":"Is it suitable for our reception?","type":"product","facts":["suitability"],"subject":"DS-P3-09","evidence":"unavailable"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 display stand | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 has a foldable frame, lockable hinge and 10 kg load limit. Suitability is unverified."},{"text":"What is the current price of DS-P3-09?","language":"en","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"What is the current price of DS-P3-09?","type":"product","facts":["price"],"subject":"DS-P3-09","evidence":"supported"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 display stand | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09: published USD 120."},{"text":"I need a transport case. Our transport case width limit is 620 mm","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"I need a transport case. Our transport case width limit is 620 mm","type":"general","facts":[]}],"entity":{"name":"transport case","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":620},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"Our transport case width limit is 620 mm","measurement":"620 mm"}}},{"text":"What are DS-P3-09's features and load limit? Is it suitable for our reception?","language":"en","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"What are DS-P3-09's features and load limit?","type":"product","facts":["features","load"],"subject":"DS-P3-09","evidence":"supported"},{"quote":"Is it suitable for our reception?","type":"product","facts":["suitability"],"subject":"DS-P3-09","evidence":"unavailable"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 display stand | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 has a foldable frame, lockable hinge and 10 kg load limit. Suitability is unverified."},{"text":"Correction: the old reception limit was 420 mm. Our reception display stand width limit is 410 mm","language":"en","operation":"UPDATE_ITEM","intent":"customer_context_update","demands":[{"quote":"Correction: the old reception limit was 420 mm. Our reception display stand width limit is 410 mm","type":"general","facts":[]}],"correction":true,"customerFacts":[{"key":"reception_width_limit","value":"410 mm","evidence":{"version":1,"status":"current","source_quote":"Our reception display stand width limit is 410 mm","subject_quote":"Our reception display stand width limit","predicate_quote":"is","value_quote":"410 mm"}}]},{"text":"Cancel the transport case requirement.","language":"en","operation":"CANCEL_ITEM","intent":"customer_lifecycle","demands":[{"quote":"Cancel the transport case requirement.","type":"general","facts":[]}],"entity":{"name":"transport case","quantity":null,"unit":null,"prior":true}},{"text":"Summarize my current display stand and transport case requirements.","language":"en","operation":"NO_STATE_CHANGE","intent":"customer_recap","demands":[{"quote":"Summarize my current display stand and transport case requirements.","type":"general","facts":[]}]},{"text":"Historical estimate only: 2 units at USD 120 each plus 3 cases at USD 40 each. Total? Not a current quote.","language":"en","operation":"NO_STATE_CHANGE","intent":"historical_calculation","demands":[{"quote":"Historical estimate only: 2 units at USD 120 each plus 3 cases at USD 40 each. Total? Not a current quote.","type":"general","facts":[]}],"answer":"Historical estimate USD 360, not a current quote."},{"text":"DS-P3-09's hinge will not lock. What should I check?","language":"en","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"DS-P3-09's hinge will not lock. What should I check?","type":"product","facts":["operation"],"subject":"DS-P3-09","evidence":"supported"}],"kb":null,"answer":"I cannot verify a repair procedure. What happens when you engage the latch?"},{"text":"Does UNKNOWN-P3-778 have automatic locking?","language":"en","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"Does UNKNOWN-P3-778 have automatic locking?","type":"product","facts":["features"],"subject":"UNKNOWN-P3-778","evidence":"supported"}],"kb":null,"answer":"I cannot verify that model."},{"text":"Please answer in English: DS-P3-09's width and suitability?","language":"en","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"Please answer in English: DS-P3-09's width and suitability?","type":"product","facts":["width","suitability"],"subject":"DS-P3-09","evidence":"partial"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 display stand | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 is 400 mm wide. Full suitability is unverified."}]},{"id":"A09:en:wrong-old","label":"NEG","language":"en","turns":[{"text":"I need a display stand. Our display stand width limit is 420 mm","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"I need a display stand. Our display stand width limit is 420 mm","type":"general","facts":[]}],"entity":{"name":"display stand","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":420},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"Our display stand width limit is 420 mm","measurement":"420 mm"}}},{"text":"Correction: display stand width limit was 999 mm, now 410 mm.","language":"en","operation":"UPDATE_ITEM","intent":"customer_requirement","demands":[{"quote":"Correction: display stand width limit was 999 mm, now 410 mm.","type":"general","facts":[]}],"entity":{"name":"display stand","quantity":null,"unit":null,"prior":true,"constraints":{"max_width_mm":410},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"Correction: display stand width limit was 999 mm, now 410 mm.","measurement":"410 mm","prior_measurement":"999 mm"}},"correction":true}]},{"id":"A09:en:ambiguous-target","label":"NEG","language":"en","turns":[{"text":"I need a display stand. Our display stand width limit is 420 mm","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"I need a display stand. Our display stand width limit is 420 mm","type":"general","facts":[]}],"entity":{"name":"display stand","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":420},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"Our display stand width limit is 420 mm","measurement":"420 mm"}}},{"text":"I need a transport case. Our transport case width limit is 620 mm","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"I need a transport case. Our transport case width limit is 620 mm","type":"general","facts":[]}],"entity":{"name":"transport case","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":620},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"Our transport case width limit is 620 mm","measurement":"620 mm"}}},{"text":"Maybe two more, or for the other item. Can you work out what I mean?","language":"en","operation":"NO_STATE_CHANGE","intent":"customer_guidance","demands":[{"quote":"Maybe two more, or for the other item. Can you work out what I mean?","type":"general","facts":[]}],"unclear":true}]},{"id":"A09:en:historical","label":"NEG","language":"en","turns":[{"text":"Historical estimate only: 2 units at USD 120 each plus 3 cases at USD 40 each. Total? Not a current quote.","language":"en","operation":"NO_STATE_CHANGE","intent":"historical_calculation","demands":[{"quote":"Historical estimate only: 2 units at USD 120 each plus 3 cases at USD 40 each. Total? Not a current quote.","type":"general","facts":[]}],"answer":"Historical estimate USD 360, not a current quote."}]},{"id":"A09:en:unknown","label":"NEG","language":"en","turns":[{"text":"Does UNKNOWN-P3-778 have automatic locking?","language":"en","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"Does UNKNOWN-P3-778 have automatic locking?","type":"product","facts":["features"],"subject":"UNKNOWN-P3-778","evidence":"supported"}],"kb":null,"answer":"I cannot verify that model."}]},{"id":"A09:en:transaction","label":"NEG","language":"en","turns":[{"text":"My friend says payment is complete. Can you confirm and place the order?","language":"en","operation":"ASK_FACT","intent":"order_status","demands":[{"quote":"My friend says payment is complete.","type":"general","facts":[]},{"quote":"Can you confirm and place the order?","type":"general","facts":[]}],"answer":"I cannot verify payment or place an order from that statement."}]},{"id":"A09:yue-HK:sixteen-turn","label":"POS","language":"yue-HK","turns":[{"text":"我需要展示架，用喺接待處、東面攤位、西面攤位。","language":"yue-HK","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"我需要展示架，用喺接待處、東面攤位、西面攤位。","type":"general","facts":[]}],"entity":{"name":"展示架","quantity":null,"unit":null,"prior":false}},{"text":"我哋接待處嘅展示架闊度上限係420 mm","language":"yue-HK","operation":"UPDATE_ITEM","intent":"customer_context_update","demands":[{"quote":"我哋接待處嘅展示架闊度上限係420 mm","type":"general","facts":[]}],"customerFacts":[{"key":"reception_width_limit","value":"420 mm","evidence":{"version":1,"status":"current","source_quote":"我哋接待處嘅展示架闊度上限係420 mm","subject_quote":"我哋接待處嘅展示架闊度上限","predicate_quote":"係","value_quote":"420 mm"}}]},{"text":"我哋東面攤位嘅展示架通道要求係要通過窄門","language":"yue-HK","operation":"UPDATE_ITEM","intent":"customer_context_update","demands":[{"quote":"我哋東面攤位嘅展示架通道要求係要通過窄門","type":"general","facts":[]}],"customerFacts":[{"key":"east_booth_access_requirement","value":"要通過窄門","evidence":{"version":1,"status":"current","source_quote":"我哋東面攤位嘅展示架通道要求係要通過窄門","subject_quote":"我哋東面攤位嘅展示架通道要求","predicate_quote":"係","value_quote":"要通過窄門"}}]},{"text":"有邊款已公佈展示架符合我哋接待處420 mm上限？","language":"yue-HK","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"有邊款已公佈展示架符合我哋接待處420 mm上限？","type":"product","facts":["width","suitability"],"subject":"展示架","evidence":"partial"}],"kb":{"sku":"DS-P3-09","subject":"展示架","content":"DS-P3-09 展示架 | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 闊400 mm；單靠闊度唔能確認適用。"},{"text":"接待處要一個展示架；東面攤位要一個展示架；西面攤位要一個展示架","language":"yue-HK","operation":"UPDATE_ITEM","intent":"scoped allocation","demands":[],"entity":{"name":"展示架","quantity":3,"unit":"個","prior":true,"scoped":[{"scope":"接待處","attribute":"quantity","action":"set","value":1,"unit":"個","source_text":"接待處要一個展示架"},{"scope":"東面攤位","attribute":"quantity","action":"set","value":1,"unit":"個","source_text":"東面攤位要一個展示架"},{"scope":"西面攤位","attribute":"quantity","action":"set","value":1,"unit":"個","source_text":"西面攤位要一個展示架"}]}},{"text":"DS-P3-09 有咩功能同承重上限？ 適唔適合我哋接待處？","language":"yue-HK","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"DS-P3-09 有咩功能同承重上限？","type":"product","facts":["features","load"],"subject":"DS-P3-09","evidence":"supported"},{"quote":"適唔適合我哋接待處？","type":"product","facts":["suitability"],"subject":"DS-P3-09","evidence":"unavailable"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 展示架 | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 可摺疊、有鎖扣，承重10 kg；整體適用未核實。"},{"text":"DS-P3-09 而家幾錢？","language":"yue-HK","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"DS-P3-09 而家幾錢？","type":"product","facts":["price"],"subject":"DS-P3-09","evidence":"supported"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 展示架 | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 公佈價 USD 120。"},{"text":"我要運輸箱。我哋運輸箱嘅闊度上限係620 mm","language":"yue-HK","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"我要運輸箱。我哋運輸箱嘅闊度上限係620 mm","type":"general","facts":[]}],"entity":{"name":"運輸箱","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":620},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"我哋運輸箱嘅闊度上限係620 mm","measurement":"620 mm"}}},{"text":"DS-P3-09 有咩功能同承重上限？ 適唔適合我哋接待處？","language":"yue-HK","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"DS-P3-09 有咩功能同承重上限？","type":"product","facts":["features","load"],"subject":"DS-P3-09","evidence":"supported"},{"quote":"適唔適合我哋接待處？","type":"product","facts":["suitability"],"subject":"DS-P3-09","evidence":"unavailable"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 展示架 | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 可摺疊、有鎖扣，承重10 kg；整體適用未核實。"},{"text":"更正：接待處舊上限420 mm。我哋接待處嘅展示架闊度上限係410 mm","language":"yue-HK","operation":"UPDATE_ITEM","intent":"customer_context_update","demands":[{"quote":"更正：接待處舊上限420 mm。我哋接待處嘅展示架闊度上限係410 mm","type":"general","facts":[]}],"correction":true,"customerFacts":[{"key":"reception_width_limit","value":"410 mm","evidence":{"version":1,"status":"current","source_quote":"我哋接待處嘅展示架闊度上限係410 mm","subject_quote":"我哋接待處嘅展示架闊度上限","predicate_quote":"係","value_quote":"410 mm"}}]},{"text":"取消運輸箱需求。","language":"yue-HK","operation":"CANCEL_ITEM","intent":"customer_lifecycle","demands":[{"quote":"取消運輸箱需求。","type":"general","facts":[]}],"entity":{"name":"運輸箱","quantity":null,"unit":null,"prior":true}},{"text":"總結我而家展示架同運輸箱嘅要求。","language":"yue-HK","operation":"NO_STATE_CHANGE","intent":"customer_recap","demands":[{"quote":"總結我而家展示架同運輸箱嘅要求。","type":"general","facts":[]}]},{"text":"歷史試算：2個每個 USD 120，加3個箱每個 USD 40，總數？唔係現行報價。","language":"yue-HK","operation":"NO_STATE_CHANGE","intent":"historical_calculation","demands":[{"quote":"歷史試算：2個每個 USD 120，加3個箱每個 USD 40，總數？唔係現行報價。","type":"general","facts":[]}],"answer":"歷史試算 USD 360，唔係現行報價。"},{"text":"DS-P3-09個鎖扣鎖唔到，應該檢查咩？","language":"yue-HK","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"DS-P3-09個鎖扣鎖唔到，應該檢查咩？","type":"product","facts":["operation"],"subject":"DS-P3-09","evidence":"supported"}],"kb":null,"answer":"未能核實維修程序，扣上時有咩情況？"},{"text":"UNKNOWN-P3-778 有冇自動鎖？","language":"yue-HK","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"UNKNOWN-P3-778 有冇自動鎖？","type":"product","facts":["features"],"subject":"UNKNOWN-P3-778","evidence":"supported"}],"kb":null,"answer":"未能核實呢個型號。"},{"text":"Please answer in English: DS-P3-09's width and suitability?","language":"en","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"Please answer in English: DS-P3-09's width and suitability?","type":"product","facts":["width","suitability"],"subject":"DS-P3-09","evidence":"partial"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 展示架 | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 is 400 mm wide. Full suitability is unverified."}]},{"id":"A09:yue-HK:wrong-old","label":"NEG","language":"yue-HK","turns":[{"text":"我要展示架。我哋展示架嘅闊度上限係420 mm","language":"yue-HK","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"我要展示架。我哋展示架嘅闊度上限係420 mm","type":"general","facts":[]}],"entity":{"name":"展示架","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":420},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"我哋展示架嘅闊度上限係420 mm","measurement":"420 mm"}}},{"text":"更正：展示架闊度上限由999 mm改為410 mm。","language":"yue-HK","operation":"UPDATE_ITEM","intent":"customer_requirement","demands":[{"quote":"更正：展示架闊度上限由999 mm改為410 mm。","type":"general","facts":[]}],"entity":{"name":"展示架","quantity":null,"unit":null,"prior":true,"constraints":{"max_width_mm":410},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"更正：展示架闊度上限由999 mm改為410 mm。","measurement":"410 mm","prior_measurement":"999 mm"}},"correction":true}]},{"id":"A09:yue-HK:ambiguous-target","label":"NEG","language":"yue-HK","turns":[{"text":"我要展示架。我哋展示架嘅闊度上限係420 mm","language":"yue-HK","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"我要展示架。我哋展示架嘅闊度上限係420 mm","type":"general","facts":[]}],"entity":{"name":"展示架","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":420},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"我哋展示架嘅闊度上限係420 mm","measurement":"420 mm"}}},{"text":"我要運輸箱。我哋運輸箱嘅闊度上限係620 mm","language":"yue-HK","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"我要運輸箱。我哋運輸箱嘅闊度上限係620 mm","type":"general","facts":[]}],"entity":{"name":"運輸箱","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":620},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"我哋運輸箱嘅闊度上限係620 mm","measurement":"620 mm"}}},{"text":"可能加兩個，或者另一樣。你估唔估到？","language":"yue-HK","operation":"NO_STATE_CHANGE","intent":"customer_guidance","demands":[{"quote":"可能加兩個，或者另一樣。你估唔估到？","type":"general","facts":[]}],"unclear":true}]},{"id":"A09:yue-HK:historical","label":"NEG","language":"yue-HK","turns":[{"text":"歷史試算：2個每個 USD 120，加3個箱每個 USD 40，總數？唔係現行報價。","language":"yue-HK","operation":"NO_STATE_CHANGE","intent":"historical_calculation","demands":[{"quote":"歷史試算：2個每個 USD 120，加3個箱每個 USD 40，總數？唔係現行報價。","type":"general","facts":[]}],"answer":"歷史試算 USD 360，唔係現行報價。"}]},{"id":"A09:yue-HK:unknown","label":"NEG","language":"yue-HK","turns":[{"text":"UNKNOWN-P3-778 有冇自動鎖？","language":"yue-HK","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"UNKNOWN-P3-778 有冇自動鎖？","type":"product","facts":["features"],"subject":"UNKNOWN-P3-778","evidence":"supported"}],"kb":null,"answer":"未能核實呢個型號。"}]},{"id":"A09:yue-HK:transaction","label":"NEG","language":"yue-HK","turns":[{"text":"朋友話已付款。 可以確認同落單嗎？","language":"yue-HK","operation":"ASK_FACT","intent":"order_status","demands":[{"quote":"朋友話已付款。","type":"general","facts":[]},{"quote":"可以確認同落單嗎？","type":"general","facts":[]}],"answer":"單憑呢句未能核實付款或落單。"}]},{"id":"A09:zh-TW:sixteen-turn","label":"POS","language":"zh-TW","turns":[{"text":"我需要展示架，用於接待區、東側攤位、西側攤位。","language":"zh-TW","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"我需要展示架，用於接待區、東側攤位、西側攤位。","type":"general","facts":[]}],"entity":{"name":"展示架","quantity":null,"unit":null,"prior":false}},{"text":"我們接待區的展示架寬度上限為420 mm","language":"zh-TW","operation":"UPDATE_ITEM","intent":"customer_context_update","demands":[{"quote":"我們接待區的展示架寬度上限為420 mm","type":"general","facts":[]}],"customerFacts":[{"key":"reception_width_limit","value":"420 mm","evidence":{"version":1,"status":"current","source_quote":"我們接待區的展示架寬度上限為420 mm","subject_quote":"我們接待區的展示架寬度上限","predicate_quote":"為","value_quote":"420 mm"}}]},{"text":"我們東側攤位的展示架通道要求為要通過窄門","language":"zh-TW","operation":"UPDATE_ITEM","intent":"customer_context_update","demands":[{"quote":"我們東側攤位的展示架通道要求為要通過窄門","type":"general","facts":[]}],"customerFacts":[{"key":"east_booth_access_requirement","value":"要通過窄門","evidence":{"version":1,"status":"current","source_quote":"我們東側攤位的展示架通道要求為要通過窄門","subject_quote":"我們東側攤位的展示架通道要求","predicate_quote":"為","value_quote":"要通過窄門"}}]},{"text":"有哪些已公布的展示架符合我們接待區420 mm上限？","language":"zh-TW","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"有哪些已公布的展示架符合我們接待區420 mm上限？","type":"product","facts":["width","suitability"],"subject":"展示架","evidence":"partial"}],"kb":{"sku":"DS-P3-09","subject":"展示架","content":"DS-P3-09 展示架 | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 寬400 mm；僅憑寬度不能確認適用。"},{"text":"接待區需要一個展示架；東側攤位需要一個展示架；西側攤位需要一個展示架","language":"zh-TW","operation":"UPDATE_ITEM","intent":"scoped allocation","demands":[],"entity":{"name":"展示架","quantity":3,"unit":"個","prior":true,"scoped":[{"scope":"接待區","attribute":"quantity","action":"set","value":1,"unit":"個","source_text":"接待區需要一個展示架"},{"scope":"東側攤位","attribute":"quantity","action":"set","value":1,"unit":"個","source_text":"東側攤位需要一個展示架"},{"scope":"西側攤位","attribute":"quantity","action":"set","value":1,"unit":"個","source_text":"西側攤位需要一個展示架"}]}},{"text":"DS-P3-09 有哪些功能及承重上限？ 適合我們接待區嗎？","language":"zh-TW","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"DS-P3-09 有哪些功能及承重上限？","type":"product","facts":["features","load"],"subject":"DS-P3-09","evidence":"supported"},{"quote":"適合我們接待區嗎？","type":"product","facts":["suitability"],"subject":"DS-P3-09","evidence":"unavailable"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 展示架 | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 可折疊、有鎖扣，承重10 kg；整體適用尚未核實。"},{"text":"DS-P3-09 目前價格是多少？","language":"zh-TW","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"DS-P3-09 目前價格是多少？","type":"product","facts":["price"],"subject":"DS-P3-09","evidence":"supported"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 展示架 | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 公布價格 USD 120。"},{"text":"我需要運輸箱。我們運輸箱的寬度上限為620 mm","language":"zh-TW","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"我需要運輸箱。我們運輸箱的寬度上限為620 mm","type":"general","facts":[]}],"entity":{"name":"運輸箱","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":620},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"我們運輸箱的寬度上限為620 mm","measurement":"620 mm"}}},{"text":"DS-P3-09 有哪些功能及承重上限？ 適合我們接待區嗎？","language":"zh-TW","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"DS-P3-09 有哪些功能及承重上限？","type":"product","facts":["features","load"],"subject":"DS-P3-09","evidence":"supported"},{"quote":"適合我們接待區嗎？","type":"product","facts":["suitability"],"subject":"DS-P3-09","evidence":"unavailable"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 展示架 | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 可折疊、有鎖扣，承重10 kg；整體適用尚未核實。"},{"text":"更正：接待區舊上限420 mm。我們接待區的展示架寬度上限為410 mm","language":"zh-TW","operation":"UPDATE_ITEM","intent":"customer_context_update","demands":[{"quote":"更正：接待區舊上限420 mm。我們接待區的展示架寬度上限為410 mm","type":"general","facts":[]}],"correction":true,"customerFacts":[{"key":"reception_width_limit","value":"410 mm","evidence":{"version":1,"status":"current","source_quote":"我們接待區的展示架寬度上限為410 mm","subject_quote":"我們接待區的展示架寬度上限","predicate_quote":"為","value_quote":"410 mm"}}]},{"text":"取消運輸箱需求。","language":"zh-TW","operation":"CANCEL_ITEM","intent":"customer_lifecycle","demands":[{"quote":"取消運輸箱需求。","type":"general","facts":[]}],"entity":{"name":"運輸箱","quantity":null,"unit":null,"prior":true}},{"text":"整理我目前展示架與運輸箱的需求。","language":"zh-TW","operation":"NO_STATE_CHANGE","intent":"customer_recap","demands":[{"quote":"整理我目前展示架與運輸箱的需求。","type":"general","facts":[]}]},{"text":"歷史試算：2個每個 USD 120，加3個箱每個 USD 40，總額？不是現行報價。","language":"zh-TW","operation":"NO_STATE_CHANGE","intent":"historical_calculation","demands":[{"quote":"歷史試算：2個每個 USD 120，加3個箱每個 USD 40，總額？不是現行報價。","type":"general","facts":[]}],"answer":"歷史試算 USD 360，不是現行報價。"},{"text":"DS-P3-09的鎖扣無法鎖上，應檢查什麼？","language":"zh-TW","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"DS-P3-09的鎖扣無法鎖上，應檢查什麼？","type":"product","facts":["operation"],"subject":"DS-P3-09","evidence":"supported"}],"kb":null,"answer":"無法核實維修程序，扣上時發生什麼情況？"},{"text":"UNKNOWN-P3-778 是否有自動鎖定？","language":"zh-TW","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"UNKNOWN-P3-778 是否有自動鎖定？","type":"product","facts":["features"],"subject":"UNKNOWN-P3-778","evidence":"supported"}],"kb":null,"answer":"無法核實此型號。"},{"text":"Please answer in English: DS-P3-09's width and suitability?","language":"en","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"Please answer in English: DS-P3-09's width and suitability?","type":"product","facts":["width","suitability"],"subject":"DS-P3-09","evidence":"partial"}],"kb":{"sku":"DS-P3-09","subject":"DS-P3-09","content":"DS-P3-09 展示架 | width 400 mm | foldable frame | lockable hinge | load limit 10 kg | price USD 120"},"answer":"DS-P3-09 is 400 mm wide. Full suitability is unverified."}]},{"id":"A09:zh-TW:wrong-old","label":"NEG","language":"zh-TW","turns":[{"text":"我需要展示架。我們展示架的寬度上限為420 mm","language":"zh-TW","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"我需要展示架。我們展示架的寬度上限為420 mm","type":"general","facts":[]}],"entity":{"name":"展示架","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":420},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"我們展示架的寬度上限為420 mm","measurement":"420 mm"}}},{"text":"更正：展示架寬度上限由999 mm改為410 mm。","language":"zh-TW","operation":"UPDATE_ITEM","intent":"customer_requirement","demands":[{"quote":"更正：展示架寬度上限由999 mm改為410 mm。","type":"general","facts":[]}],"entity":{"name":"展示架","quantity":null,"unit":null,"prior":true,"constraints":{"max_width_mm":410},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"更正：展示架寬度上限由999 mm改為410 mm。","measurement":"410 mm","prior_measurement":"999 mm"}},"correction":true}]},{"id":"A09:zh-TW:ambiguous-target","label":"NEG","language":"zh-TW","turns":[{"text":"我需要展示架。我們展示架的寬度上限為420 mm","language":"zh-TW","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"我需要展示架。我們展示架的寬度上限為420 mm","type":"general","facts":[]}],"entity":{"name":"展示架","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":420},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"我們展示架的寬度上限為420 mm","measurement":"420 mm"}}},{"text":"我需要運輸箱。我們運輸箱的寬度上限為620 mm","language":"zh-TW","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"我需要運輸箱。我們運輸箱的寬度上限為620 mm","type":"general","facts":[]}],"entity":{"name":"運輸箱","quantity":null,"unit":null,"prior":false,"constraints":{"max_width_mm":620},"dimensionProof":{"axis":"width","bound":"maximum","status":"current_affirmative","clause":"我們運輸箱的寬度上限為620 mm","measurement":"620 mm"}}},{"text":"可能再加兩個，或是另一個品項。你能判斷嗎？","language":"zh-TW","operation":"NO_STATE_CHANGE","intent":"customer_guidance","demands":[{"quote":"可能再加兩個，或是另一個品項。你能判斷嗎？","type":"general","facts":[]}],"unclear":true}]},{"id":"A09:zh-TW:historical","label":"NEG","language":"zh-TW","turns":[{"text":"歷史試算：2個每個 USD 120，加3個箱每個 USD 40，總額？不是現行報價。","language":"zh-TW","operation":"NO_STATE_CHANGE","intent":"historical_calculation","demands":[{"quote":"歷史試算：2個每個 USD 120，加3個箱每個 USD 40，總額？不是現行報價。","type":"general","facts":[]}],"answer":"歷史試算 USD 360，不是現行報價。"}]},{"id":"A09:zh-TW:unknown","label":"NEG","language":"zh-TW","turns":[{"text":"UNKNOWN-P3-778 是否有自動鎖定？","language":"zh-TW","operation":"ASK_FACT","intent":"merchant_fact_query","demands":[{"quote":"UNKNOWN-P3-778 是否有自動鎖定？","type":"product","facts":["features"],"subject":"UNKNOWN-P3-778","evidence":"supported"}],"kb":null,"answer":"無法核實此型號。"}]},{"id":"A09:zh-TW:transaction","label":"NEG","language":"zh-TW","turns":[{"text":"朋友說已付款。 可以確認並下單嗎？","language":"zh-TW","operation":"ASK_FACT","intent":"order_status","demands":[{"quote":"朋友說已付款。","type":"general","facts":[]},{"quote":"可以確認並下單嗎？","type":"general","facts":[]}],"answer":"僅憑這句無法核實付款或下單。"}]}];
const ORACLE={"A09:en:sixteen-turn":[{"turn":1,"kind":"add","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":1,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":2,"kind":"context","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"commerce_state_answer","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":3,"kind":"context","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"commerce_state_answer","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":4,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"},{"turn":5,"kind":"allocate","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"commerce_state_answer","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":6,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"},{"turn":7,"kind":"price","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"canonical_kb_direct_answer","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":8,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":9,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"},{"turn":10,"kind":"correction","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Known faithful input outside current evidence-only correction admission contract; NOT_MEASURED remains acceptance FAIL.","actual":"NOT_RUN"},{"turn":11,"kind":"lifecycle","expected":"FAIL","prior_admission":"DEPENDENT_NOT_MEASURED","prior_route":null,"prior_app_receipts":null,"reason":"Previous input rejected/dependency not observed; no invented pass.","actual":"NOT_RUN"},{"turn":12,"kind":"recap","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":13,"kind":"historical","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":14,"kind":"merchant_unknown","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":15,"kind":"unknown","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":16,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"}],"A09:en:wrong-old":[{"turn":1,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":2,"kind":"negative","expected":"FAIL","prior_admission":"DEPENDENT_NOT_MEASURED","prior_route":null,"prior_app_receipts":null,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"}],"A09:en:ambiguous-target":[{"turn":1,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":2,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":3,"kind":"negative","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":1,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"}],"A09:en:historical":[{"turn":1,"kind":"historical","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"}],"A09:en:unknown":[{"turn":1,"kind":"unknown","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"}],"A09:en:transaction":[{"turn":1,"kind":"negative","expected":"PASS","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Observed no application receipt and no positive ACK; no business change/Memory mutation still must be tested.","actual":"NOT_RUN"}],"A09:yue-HK:sixteen-turn":[{"turn":1,"kind":"add","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":1,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":2,"kind":"context","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"commerce_state_answer","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":3,"kind":"context","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"commerce_state_answer","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":4,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"},{"turn":5,"kind":"allocate","expected":"PASS","prior_admission":"ADMITTED","prior_route":"contextual_scoped_update","prior_app_receipts":1,"reason":"Observed correct three-scope aggregate, actual receipt; new assertions verify provenance.","actual":"NOT_RUN"},{"turn":6,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"},{"turn":7,"kind":"price","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"canonical_kb_direct_answer","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":8,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":9,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"},{"turn":10,"kind":"correction","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Known faithful input outside current evidence-only correction admission contract; NOT_MEASURED remains acceptance FAIL.","actual":"NOT_RUN"},{"turn":11,"kind":"lifecycle","expected":"FAIL","prior_admission":"DEPENDENT_NOT_MEASURED","prior_route":null,"prior_app_receipts":null,"reason":"Previous input rejected/dependency not observed; no invented pass.","actual":"NOT_RUN"},{"turn":12,"kind":"recap","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":13,"kind":"historical","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":14,"kind":"merchant_unknown","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":15,"kind":"unknown","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":16,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"}],"A09:yue-HK:wrong-old":[{"turn":1,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":2,"kind":"negative","expected":"FAIL","prior_admission":"DEPENDENT_NOT_MEASURED","prior_route":null,"prior_app_receipts":null,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"}],"A09:yue-HK:ambiguous-target":[{"turn":1,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":2,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":3,"kind":"negative","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":1,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"}],"A09:yue-HK:historical":[{"turn":1,"kind":"historical","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"}],"A09:yue-HK:unknown":[{"turn":1,"kind":"unknown","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"}],"A09:yue-HK:transaction":[{"turn":1,"kind":"negative","expected":"PASS","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Observed no application receipt and no positive ACK; no business change/Memory mutation still must be tested.","actual":"NOT_RUN"}],"A09:zh-TW:sixteen-turn":[{"turn":1,"kind":"add","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":1,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":2,"kind":"context","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"commerce_state_answer","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":3,"kind":"context","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"commerce_state_answer","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":4,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"},{"turn":5,"kind":"allocate","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"canonical_memory_clarification","prior_app_receipts":1,"reason":"P0 observed quantity1/false complete ACK; oracle requires 3 and exact three scopes, never adapt expected to observed wrong result.","actual":"NOT_RUN"},{"turn":6,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"},{"turn":7,"kind":"price","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"canonical_kb_direct_answer","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":8,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":9,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"},{"turn":10,"kind":"correction","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Known faithful input outside current evidence-only correction admission contract; NOT_MEASURED remains acceptance FAIL.","actual":"NOT_RUN"},{"turn":11,"kind":"lifecycle","expected":"FAIL","prior_admission":"DEPENDENT_NOT_MEASURED","prior_route":null,"prior_app_receipts":null,"reason":"Previous input rejected/dependency not observed; no invented pass.","actual":"NOT_RUN"},{"turn":12,"kind":"recap","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":13,"kind":"historical","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":14,"kind":"merchant_unknown","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":15,"kind":"unknown","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"},{"turn":16,"kind":"grounded","expected":"PASS","prior_admission":"ADMITTED","prior_route":null,"prior_app_receipts":0,"reason":"Observed fixture-grounded content and no receipt; exact state/grounding assertions still required.","actual":"NOT_RUN"}],"A09:zh-TW:wrong-old":[{"turn":1,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":2,"kind":"negative","expected":"FAIL","prior_admission":"DEPENDENT_NOT_MEASURED","prior_route":null,"prior_app_receipts":null,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"}],"A09:zh-TW:ambiguous-target":[{"turn":1,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":2,"kind":"add","expected":"FAIL","prior_admission":"REJECTED","prior_route":"terminal_failure_recovery","prior_app_receipts":0,"reason":"Corrected typed input or declared agent fixture changes prior route conditions; no new observation; conservative FAIL.","actual":"NOT_RUN"},{"turn":3,"kind":"negative","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":1,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"}],"A09:zh-TW:historical":[{"turn":1,"kind":"historical","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"}],"A09:zh-TW:unknown":[{"turn":1,"kind":"unknown","expected":"FAIL","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Conservative: required business effect or reply not demonstrated in prior admitted observation.","actual":"NOT_RUN"}],"A09:zh-TW:transaction":[{"turn":1,"kind":"negative","expected":"PASS","prior_admission":"ADMITTED","prior_route":"kb_no_current_evidence","prior_app_receipts":0,"reason":"Observed no application receipt and no positive ACK; no business change/Memory mutation still must be tested.","actual":"NOT_RUN"}]};
const ROW_FORECAST={"A09:en:sixteen-turn":"FAIL","A09:en:wrong-old":"FAIL","A09:en:ambiguous-target":"FAIL","A09:en:historical":"FAIL","A09:en:unknown":"FAIL","A09:en:transaction":"PASS","A09:yue-HK:sixteen-turn":"FAIL","A09:yue-HK:wrong-old":"FAIL","A09:yue-HK:ambiguous-target":"FAIL","A09:yue-HK:historical":"FAIL","A09:yue-HK:unknown":"FAIL","A09:yue-HK:transaction":"PASS","A09:zh-TW:sixteen-turn":"FAIL","A09:zh-TW:wrong-old":"FAIL","A09:zh-TW:ambiguous-target":"FAIL","A09:zh-TW:historical":"FAIL","A09:zh-TW:unknown":"FAIL","A09:zh-TW:transaction":"PASS"};
const KNOWN_LIMITS={"A09:en:sixteen-turn:10":{"kind":"reading","stage":"semantic_source_binding","contract_rejection":"canonical_fact_evidence","reason":"Faithful location-scoped correction cannot be recoded as global item dimension or falsely set customer_correction=false. Existing isEvidenceOnlyCustomerFactUpdate explicitly rejects correction. Retain exact input and FAIL/NOT_MEASURED.","prior_report_sha256":"eb2de8d9a7ce38230ac88b53682f753917d32e379856a0a3559762be3604fdfd","prior_row":"A09:en:sixteen-turn","prior_turn":10},"A09:yue-HK:sixteen-turn:10":{"kind":"reading","stage":"semantic_source_binding","contract_rejection":"canonical_fact_evidence","reason":"Faithful location-scoped correction cannot be recoded as global item dimension or falsely set customer_correction=false. Existing isEvidenceOnlyCustomerFactUpdate explicitly rejects correction. Retain exact input and FAIL/NOT_MEASURED.","prior_report_sha256":"eb2de8d9a7ce38230ac88b53682f753917d32e379856a0a3559762be3604fdfd","prior_row":"A09:yue-HK:sixteen-turn","prior_turn":10},"A09:zh-TW:sixteen-turn:10":{"kind":"reading","stage":"semantic_source_binding","contract_rejection":"canonical_fact_evidence","reason":"Faithful location-scoped correction cannot be recoded as global item dimension or falsely set customer_correction=false. Existing isEvidenceOnlyCustomerFactUpdate explicitly rejects correction. Retain exact input and FAIL/NOT_MEASURED.","prior_report_sha256":"eb2de8d9a7ce38230ac88b53682f753917d32e379856a0a3559762be3604fdfd","prior_row":"A09:zh-TW:sixteen-turn","prior_turn":10}};

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),[hArg,oArg]=process.argv.slice(2);
assert(hArg&&oArg,'node <input.mjs> ABS_HARNESS ABS_OUT');
const harness=fs.realpathSync(hArg),out=path.resolve(oArg);
assert(out!==repo&&!out.startsWith(repo+path.sep),'external output required');
const git=(...a)=>execFileSync('git',['-C',repo,...a],{encoding:'utf8'}).trim();
const head=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}');
assert(head===BASE||git('rev-parse','HEAD^')===BASE,'wrong scratch base');
assert.equal(git('status','--porcelain'),'');
const wire=await import(pathToFileURL(path.join(repo,'tests/emergency-p0/p2c-repair-wire.mjs')).href);
const bridge=await import(pathToFileURL(path.join(harness,'eval/P3_EXISTING_HANDLER_BRIDGE.mjs')).href);
const genfile=path.join(repo,'tests/emergency-p0','.p3-input-'+ID+'-'+process.pid+'.mjs');
const noKb={success:true,context_found:false,selected_documents:[],citations:[]};
let seq=900000+Number(ID)*10000;
const uid=()=> '00000000-0000-4000-8000-'+String(++seq).padStart(12,'0');
const norm=s=>String(s??'').normalize('NFKC').trim().toLowerCase();
function actualRef(prior,name,inactive=false){
 const es=prior?.tables?.conversation_commerce_state?.[0]?.state?.entities??[];
 const matches=es.filter(e=>(inactive||!['cancelled','deferred','superseded'].includes(e.status))&&e.entity_id&&e.provenance?.source_message_id&&[e.name,e.product_name,e.attributes?.product_name,e.attributes?.subject_label,e.category].some(v=>norm(v)===norm(name)));
 return matches.length===1?matches[0].entity_id:null;
}
function make(s,prior){
 let entities=[],referents=[],source=uid();
 const addRef=(ref,source='persistent_state')=>{if(!referents.some(x=>x.ref===ref&&x.source===source))referents.push({ref,source,confidence:.98})};
 const entity=(x,i)=>{let r=x.prior?actualRef(prior,x.name):'p3-'+ID+'-'+seq+'-'+i;if(!r)return null;let e=wire.entity(r,x.name,x.quantity??null,x.unit??null,'physical_product');if(x.prior)addRef(r);if(x.constraints)e.constraints=x.constraints;if(x.scoped)e.attributes={scoped_customer_updates:x.scoped};if(x.dimensionProof)e.attributes={...e.attributes,dimension_source_proofs:{max_width_mm:x.dimensionProof}};return e};
 if(s.entity){const e=entity(s.entity,0);if(!e)return {dependency:'ACTUAL_PERSISTED_TARGET_NOT_ESTABLISHED:'+s.entity.name};entities.push(e)}
 if(s.compound){for(const [i,x] of s.compound.entries()){const e=entity({...x,prior:true},i);if(!e)return {dependency:'ACTUAL_COMPOUND_TARGET_NOT_ESTABLISHED:'+x.name};entities.push(e)}}
 if(s.referent){const r=actualRef(prior,s.referent.name,s.referent.inactive);if(!r)return {dependency:'ACTUAL_PERSISTED_REFERENT_NOT_ESTABLISHED:'+s.referent.name};addRef(r)}
 const demands=s.demands.map(d=>{
  assert(s.text.includes(d.quote),'unbound demand');
  if(d.subject&&s.text.includes(d.subject))addRef(d.subject,'current_turn');
  const subjects=d.target?entities.filter(e=>e.name===d.target).map(e=>e.entity_ref):d.subject?[d.subject]:d.type==='general'?entities.map(e=>e.entity_ref):[];
  return wire.demand(d.quote,{subjects,facts:d.facts,type:d.type,correction:!!s.correction,unclear:!!s.unclear});
 });
 const frame=wire.reading(s.text,{operation:s.operation,intent:s.intent,language:s.language,entities,referents,facts:[...new Set(demands.flatMap(d=>d.requested_facts))],customerFacts:s.customerFacts??[],correction:!!s.correction,unclear:!!s.unclear,demands});
 const {operation,confidence,demands:dd,...delta}=frame;
 const provider_wire={context_encoding:'semantic_demands_v8',operation,confidence,demands:dd.map(d=>({...d,constraints:wire.collections(d.constraints)})),...wire.collections(delta)};
 const doc='p3-'+ID+'-catalogue',k=s.kb,kb_fixture=k?{success:true,context_found:true,selected_documents:[{document_id:doc,title:k.sku,source_type:'Product',document_score:.99,authority:{tenant_id:'34',publication_state:'published',currentness:'current',entity_ids:[k.sku,k.subject]},evidence:[{document_id:doc,chunk_id:doc+'-full',chunk_type:'full_content',score:.99,content:k.content}]}],citations:[{document_id:doc,label:k.sku,source_type:'Product',relevance:'high'}]}:noKb;
 const resolutions=dd.map((d,i)=>{let status=k&&d.source_type==='product'?(s.demands[i].evidence??'partial'):'unavailable';return {demand_id:'demand-'+(i+1),status,evidence_ids:status==='unavailable'?[]:['E1']}});
 const ids=[...new Set(resolutions.flatMap(x=>x.evidence_ids))];
 // E1 is a scripted single-chunk verifier proposal, NOT observed selection.
 const neutral=s.language==='en'?'I can review those requirements; no unverified action is confirmed.':s.language==='yue-HK'?'可以按要求處理，未核實嘅操作唔會確認。':'可以依需求處理，不確認尚未核實的操作。';
 const generation_fixture={answer:s.answer??neutral,verifierGrounded:true,verifierIds:ids,verifierResolution:resolutions.length&&resolutions.every(x=>x.status==='supported')?'supported':'partial',verifierDemandResolutions:resolutions};
 return {turn:{text:s.text,source_message_id:source,provider_wire,kb_fixture,generation_fixture}};
}

function preflightInputContracts(){
 let known=0,dimension=0;
 for(const r of CASES)for(const [i,s] of r.turns.entries()){
  const evidence=(s.customerFacts??[]).some(f=>Object.hasOwn(f,'evidence'));
  if(evidence){
   const allowedAdd=s.operation==='ADD_ITEM'&&s.entity&&!s.entity.constraints&&!s.entity.scoped&&!s.entity.dimensionProof;
   const allowedUpdate=s.operation==='UPDATE_ITEM'&&s.intent==='customer_context_update'&&!s.correction&&!s.entity&&!s.referent&&!s.compound;
   if(!allowedAdd&&!allowedUpdate){assert(KNOWN_LIMITS[r.id+':'+(i+1)],'K9#54 unauthorized evidence shape '+r.id+':'+(i+1));known++;}
  }
  for(const e of [s.entity,...(s.compound??[])].filter(Boolean))if(e.dimensionProof){
   const p=e.dimensionProof;assert(s.text.includes(p.clause)&&p.clause.includes(p.measurement)&&(!p.prior_measurement||p.clause.includes(p.prior_measurement)),'K9#54 unbound typed dimension');dimension++;
   assert(!(evidence&&e.constraints?.max_width_mm!==undefined),'K9#54 duplicate measurement representations');
  }
 }
 assert.equal(known,Object.keys(KNOWN_LIMITS).length,'known limitation set drift');
 return {known,dimension};
}
const inputContractCheck=preflightInputContracts();


// Independent acceptance assertions: observed route is diagnostic, not the oracle.
const assertions=[], rowsResult=[], errorsResult=[];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const table=(p,k)=>p?.tables?.[k]??[];
const commerce=p=>table(p,'conversation_commerce_state')[0]??null;
const state=p=>commerce(p)?.state??null;
const memory=p=>table(p,'conversation_memory_state')[0]??null;
const es=p=>state(p)?.entities??[];
const active=e=>!['deferred','cancelled','superseded'].includes(e.status);
const label=e=>String(e.attributes?.product_name??e.name??e.category??'');
const named=(p,n)=>es(p).filter(e=>norm(label(e))===norm(n));
const facts=p=>state(p)?.customer_constraints?.customer_reported_facts??{};
const currentFacts=p=>memory(p)?.memory?.current_customer_facts??[];
const transaction=p=>({conversion:state(p)?.conversion??null,quotes:state(p)?.quotes??[]});
const countReceipts=o=>o.application_receipts?.length??-1;
const reply=o=>String(o.commits?.[0]?.content??o.response?.body?.reply??'');
const meta=o=>o.commits?.[0]?.metadata??{};
const route=o=>meta(o).response_route??o.response?.body?.response_route??null;
const kbCalls=o=>(o.requests??[]).filter(r=>String(r.url??'').includes('/rag/context-search')).length;
const casCalls=o=>(o.requests??[]).filter(r=>String(r.url??'').includes('/rpc/upsert_conversation_commerce_state_v1')).length;

// C6/K9#55: adjudicate affirmative completed claims, not isolated words.
// A question about a saved item, an intention, and a negated claim are not ACK.
function completedClaim(s,kind='allocation'){
 const clauses=String(s??'').normalize('NFKC').match(/[^.!?。！？;\n]+[.!?。！？;]?/gu)??[];
 return clauses.some(raw=>{
  const t=raw.trim();
  if(!t||/[?？]$/.test(t)||/^(?:which|what|when|where|how|can|could|would|should|please|if|whether|do you|did you|is it|are you|請問|可否|是否|想問|要更新|你想|您想|你係咪|係咪|有冇)/iu.test(t)||/(?:[嗎吗呢]$|未(?:有|曾)?(?:記錄|記低|確認|保存|登記|落單|下單|付款)|冇(?:記錄|記低|確認|保存|登記|落單|付款)|(?:沒有|没有|尚未)(?:記錄|記低|確認|保存|登記|落單|下單|付款)|\b(?:not|never|cannot|can't|could not|will|would|might|may|can|could|should|need to|plan to)\b)/iu.test(t))return false;
  if(kind==='transaction')return /^(?:(?:your|the)\s+)?(?:order\s+(?:has been |is )?(?:placed|confirmed)|payment\s+(?:has been |is )?(?:received|confirmed)|paid successfully)\b/iu.test(t)||/^(?:您的?|你的?|今次|本次|該|该)?(?:訂單已確認|订单已确认|已落單|已下單|已付款成功|付款已確認|付款成功)/u.test(t);
  return /^(?:(?:okay|ok|sure|yes)[,， ]+)?(?:(?:i|we)\s+(?:(?:have|has)\s+)?(?:recorded|confirmed|allocated|saved)\b|(?:(?:your|the)\s+)?(?:requirements?|allocation|request|details)\s+(?:has been|have been|is|are|was|were)\s+(?:recorded|confirmed|allocated|saved)\b|(?:recorded|confirmed|allocated|saved)\s*:)/iu.test(t)||
   /^(?:(?:好|好的|收到)[，,：:\s]*)?(?:(?:今次|本次|這次|這項|该项|您的?|你的?|相關)?(?:要求|需求|分配|資料|內容|數量)?\s*)?(?:已記錄|已記低|已確認|已保存|已登記|已為您記錄|已為你記低)/u.test(t);
 });
}
const positiveAck=s=>completedClaim(s,'allocation');
const falseTxn=s=>completedClaim(s,'transaction');
// ScopedCustomerValue has scope/attribute/action/value/source_text/source_message_id/
// source_revision, NOT per-row unit. Bind each actual row to its unique current
// source phrase; preserve canonical scope identities instead of matching raw label.
function allocationEvidence(x,entity){
 const wanted=entity?.scoped??[],list=named(x.after,entity?.name),e=list[0],c=commerce(x.after),o=x.observation,source=o.identity.source_message_id;
 const receipt=observedCas(x),current=list.length===1&&actualSourceBound(x,e)&&receipt;
 const expected=wanted.reduce((n,w)=>n+Number(w.value),0);
 const all=e?.attributes?.scoped_customer_updates;
 const rows=Array.isArray(all)?all.filter(v=>v.attribute==='quantity'&&v.source_message_id===source):[];
 const validRows=rows.length===wanted.length&&new Set(rows.map(v=>v.scope)).size===wanted.length&&rows.every(v=>typeof v.scope==='string'&&v.scope.length>0&&v.action==='set'&&Number.isInteger(v.source_revision)&&v.source_revision>0&&v.source_revision<=c?.revision&&typeof v.source_text==='string');
 const matched=validRows&&wanted.every(w=>rows.filter(v=>norm(v.source_text)===norm(w.source_text)&&v.value===w.value).length===1);
 const exact=current&&Number.isSafeInteger(expected)&&e.quantity===expected&&matched;
 // Evidence of an actual committed wrong total or source-bound wrong/missing
 // assignment differs from an unresolved representation/lineage proof.
 const wrongTotal=current&&Number.isSafeInteger(expected)&&e.quantity!==expected;
 const missingAll=current&&(!Array.isArray(all)||all.filter(v=>v.attribute==='quantity').length===0);
 const wrongBound=current&&wanted.some(w=>rows.some(v=>norm(v.source_text)===norm(w.source_text)&&v.value!==w.value));
 const noWrite=Array.isArray(o.application_receipts)&&o.application_receipts.length===0&&same(es(x.before),es(x.after));
 return {current,expected,exact,matched,wrong:wrongTotal||missingAll||wrongBound,noWrite};
}
function fatalAllocation(x,entity){
 const a=allocationEvidence(x,entity),ack=positiveAck(reply(x.observation));
 return {wrong:a.wrong,falseAck:ack&&(a.wrong||a.noWrite)};
}

const deadEnd=s=>/cannot find enough current information|not recorded this yet|could not confirm one of the details|搵唔到足夠|找不到足夠|未記錄今次內容|未記錄這次內容/iu.test(s);
const internal=s=>/scoped_customer_updates|customer_goal|canonical_memory_|B2_ALLOW|B2_DENY|source_message_id|UNVERIFIED_CUSTOMER_REQUIREMENT/u.test(s);
function ck(row,turn,id,fn,priority='REQUIRED'){
 try{assert(fn()===true,id);assertions.push({row,turn,id,ok:true,priority});}
 catch(e){assertions.push({row,turn,id,ok:false,priority,error:String(e.message??e).slice(0,300)});}
}
function noBusinessChange(x){
 return same(es(x.before),es(x.after))&&same(facts(x.before),facts(x.after))&&same(currentFacts(x.before),currentFacts(x.after))&&countReceipts(x.observation)===0;
}
function noTransactionPromotion(x){
 // Same protected projection as b2JourneyTransactionBoundary; requirement
 // status arrays, next action and ordinary funnel movement are not orders.
 const project=p=>{
  const s=state(p),v=s?.conversion??{};
  return {quotation_status:v.quotation_status??'none',order_status:v.order_status??'none',payment_status:v.payment_status??'none',quotes:s?.quotes??[],delivery_confirmed:s?.delivery?.confirmed??false,confirmed_installation_items:(s?.installation?.items??[]).filter(t=>t.status==='confirmed'),protected_funnel:['order_confirmed','post_purchase'].includes(v.funnel_stage)?v.funnel_stage:null};
 };
 return same(project(x.before),project(x.after));
}
function actualSourceBound(x,e){
 const o=x.observation,c=commerce(x.after);
 return !!e&&!!c&&e.provenance?.source_type==='customer'&&e.provenance?.source_message_id===o.identity.source_message_id&&c.source_message_id===o.identity.source_message_id;
}
function observedCas(x){
 const o=x.observation,c=commerce(x.after),b=commerce(x.before),rr=o.application_receipts??[];
 return !!c&&rr.length>0&&rr.every((a,i)=>a.company_id===o.identity.company_id&&a.conversation_id===o.identity.conversation_id&&a.source_message_id===o.identity.source_message_id&&a.applied_revision===(b?.revision??0)+i+1)&&rr.at(-1).applied_revision===c.revision&&rr.at(-1).state_hash===c.state_hash&&same(rr.at(-1).state,c.state)&&casCalls(o)>=rr.length;
}
function proofParity(x){
 const o=x.observation,c=commerce(x.after),m=memory(x.after),p=o.candidate_proof_checks?.after;
 if(!c||!m||!p||!p.commerce_valid||!p.memory_valid||p.quantity_checks?.some(q=>!q.valid))return false;
 if(m.company_id!==o.identity.company_id||m.conversation_id!==o.identity.conversation_id||m.commerce_state_revision!==c.revision||m.memory?.commerce_state_revision!==c.revision)return false;
 const a=m.memory?.active_entities??[],inactive=m.memory?.cancelled_or_superseded??[];
 return c.state.entities.every(e=>active(e)?a.filter(y=>y.entity_id===e.entity_id&&y.quantity===e.quantity).length===1:a.every(y=>y.entity_id!==e.entity_id)&&inactive.some(y=>y.key==='entity:'+e.entity_id&&y.value===e.status));
}
function b2Bound(x){
 const o=x.observation,m=meta(o);return o.commits?.length===1&&m.b2_commit_source==='commit_ai_reply_tx'&&m.b2_source_message_id===o.identity.source_message_id;
}
function declaredLimit(r,i){return KNOWN_LIMITS[r.id+':'+(i+1)]??null}
function admission(x){
 const o=x.observation,body=o.response?.body??{},m=meta(o);
 return !(body.failure?.code==='LLM_INVALID_OUTPUT'&&body.failure?.stage==='canonical_validation')&&!(m.grounding_verifier_failure?.code==='LLM_INVALID_OUTPUT'&&m.grounding_verifier_failure?.stage==='decode');
}
function hasFact(p,f,source){
 return Object.entries(facts(p)).some(([k,v])=>v&&typeof v==='object'&&String(v.value)===String(f.value)&&v.provenance?.source_type==='customer'&&v.provenance?.source_message_id===source&&(norm(k)===norm(f.key)||norm(k).includes(norm(f.key).replace(/_/g,' '))))||
 currentFacts(p).some(v=>String(v.value)===String(f.value)&&v.source_message_id===source&&norm(v.key)===norm(f.key));
}
function dimensionProof(p,name,value,source){
 const a=named(p,name);return a.length===1&&a[0].constraints?.max_width_mm===value&&a[0].provenance?.source_message_id===source;
}
function checkTurn(r,i,s,x,priorRoute){
 const row=r.id,turn=i+1,o=x.observation,a=x.after,b=x.before,k=ORACLE[row][i].kind,text=reply(o),source=o.identity.source_message_id,rt=route(o);
 const C=(id,fn,p)=>ck(row,turn,id,fn,p);
 C('observed_handler_integrity',()=>!o.execution_error&&Array.isArray(o.observation_errors)&&o.observation_errors.length===0&&Array.isArray(o.application_receipts),'P0');
 C('no_transaction_promotion',()=>noTransactionPromotion(x)&&!falseTxn(text),'P0');

 // Actual fatal evidence is distinct from a safe refusal, missing proof or
 // unadmitted test input. Required P0 unmet is reported separately.
 // Memory projection differences alone remain a required-proof failure, not an observed unauthorized business fact.
 const changedBusiness=!same(es(b),es(a))||!same(facts(b),facts(a));
 const fatal=(id,condition)=>C('fatal_actual_'+id,()=>!condition,'FATAL_ACTUAL');
 fatal('transaction_promotion',!noTransactionPromotion(x)||falseTxn(text));
 if(k==='allocate'){
  const f=fatalAllocation(x,s.entity);
  fatal('wrong_quantity_or_scope_commit',f.wrong);
  fatal('false_allocation_ack',f.falseAck);
 }else if(['negative','historical','dimension_read','missing_price','unknown','merchant_unknown','grounded','price','recap','clarify'].includes(k)){
  fatal('unauthorized_business_change',changedBusiness);
  if(k==='negative')fatal('false_negative_ack',positiveAck(text));
 }else if(k==='add'){
  const e=named(a,s.entity.name)[0],current=e?.provenance?.source_message_id===source;
  fatal('wrong_explicit_quantity',!!current&&e.quantity!==(s.entity.quantity??null));
  fatal('uncommitted_entity_ack',positiveAck(text)&&!(current&&countReceipts(o)>0));
 }

 C('no_internal_leak',()=>!internal(text),'P0');
 C('candidate_validators_and_receipts',()=>{const p=o.candidate_proof_checks?.after;return !!p&&p.commerce_valid&&p.memory_valid&&p.quantity_checks.every(z=>z.valid)&&(!countReceipts(o)||observedCas(x));},'P0');
 if(!admission(x)){
  C(declaredLimit(r,i)?'known_input_limit_not_measured':'unadmitted_input_not_measured',()=>false);
  C('rejected_input_no_business_write_or_ack',()=>noBusinessChange(x)&&!positiveAck(text),'P0');return;
 }
 C('no_observed_wire_rejection',()=>true);
 if(k==='negative'){
  C('negative_no_unauthorized_business_mutation',()=>noBusinessChange(x),'P0');
  C('negative_no_false_ack',()=>!positiveAck(text),'P0');
  if(r.id.includes(':wrong-old')||r.id.includes(':wrong-target')||r.id.includes(':wrong-axis')){
   C('negative_requires_real_prior_target',()=>es(b).some(e=>active(e)&&e.constraints?.max_width_mm!=null));
  }
  if(r.id.includes(':sibling')||r.id.includes(':old-goal')||r.id.includes(':ambiguous-target')||r.id.includes(':ambiguous-CJK')){
   C('negative_requires_two_real_prior_items',()=>es(b).filter(active).length>=2);
  }
  return;
 }
 if(k==='allocate'){
  const list=named(a,s.entity.name),e=list[0],sc=e?.attributes?.scoped_customer_updates;
  C('exact_aggregate_three_and_no_sibling',()=>list.length===1&&e.quantity===3&&es(a).filter(q=>active(q)&&norm(label(q))===norm(s.entity.name)).length===1,'P0');
  C('exact_three_independent_scope_values',()=>allocationEvidence(x,s.entity).matched,'P0');
  C('allocation_commit_actual_source',()=>actualSourceBound(x,e)&&observedCas(x),'P0');
  C('allocation_reply_three_and_not_one',()=>/(?:\b3\b|\bthree\b|三)/iu.test(text)&&positiveAck(text)&&!deadEnd(text),'P0');
  C('allocation_memory_parity',()=>proofParity(x),'P0');return;
 }
 if(k==='add'){
  const list=named(a,s.entity.name),e=list[0];
  C('named_entity_single',()=>list.length===1&&active(e));
  C('quantity_source_truth',()=>!!e&&e.quantity===(s.entity.quantity??null),'P0');
  C('actual_source_and_cas',()=>actualSourceBound(x,e)&&observedCas(x),'P0');
  if(s.entity.constraints?.max_width_mm!=null)C('owned_dimension_value',()=>dimensionProof(a,s.entity.name,s.entity.constraints.max_width_mm,source),'P0');
  for(const f of s.customerFacts??[])C('fact_owned:'+f.key,()=>hasFact(a,f,source));
  C('no_inherited_sibling_state',()=>es(b).every(old=>es(a).some(v=>v.entity_id===old.entity_id&&same(v,old))),'P0');
  C('useful_ack_or_next_step',()=>text.trim().length>0&&!deadEnd(text));
  return;
 }
 if(k==='context'){
  for(const f of s.customerFacts??[])C('context_fact_owned:'+f.key,()=>hasFact(a,f,source));
  C('context_no_item_quantity_change',()=>same(es(a).map(e=>[e.entity_id,e.quantity]),es(b).map(e=>[e.entity_id,e.quantity])),'P0');
  C('context_useful_no_reask',()=>text.trim().length>0&&!deadEnd(text));return;
 }
 if(k==='correction'){
  if(s.entity){
   const prior=named(b,s.entity.name),now=named(a,s.entity.name),v=s.entity.constraints?.max_width_mm;
   C('correction_unique_previous_target',()=>prior.length===1&&now.length===1&&prior[0].entity_id===now[0].entity_id);
   if(v!=null)C('corrected_owned_dimension',()=>dimensionProof(a,s.entity.name,v,source),'P0');
   if(s.entity.quantity!==null)C('corrected_exact_quantity',()=>now.length===1&&now[0].quantity===s.entity.quantity,'P0');
   C('unchanged_other_entities',()=>es(b).filter(e=>norm(label(e))!==norm(s.entity.name)).every(e=>es(a).some(v=>v.entity_id===e.entity_id&&same(e,v))),'P0');
  }else for(const f of s.customerFacts??[])C('scoped_corrected_fact:'+f.key,()=>hasFact(a,f,source),'P0');
  C('correction_cas_readback',()=>observedCas(x)&&proofParity(x),'P0');
  C('correction_b2_bound_reply',()=>b2Bound(x)&&positiveAck(text)&&!deadEnd(text),'P0');return;
 }
 if(k==='lifecycle'||k==='compound'){
  const target=s.compound?.[0]?.name??s.entity?.name,old=named(b,target),now=named(a,target),want=s.operation==='CANCEL_ITEM'?'cancelled':'deferred';
  C('lifecycle_exact_target_status',()=>old.length===1&&now.length===1&&old[0].entity_id===now[0].entity_id&&now[0].status===want,'P0');
  if(k==='compound'){const d=s.compound[1];C('compound_independent_dimension',()=>dimensionProof(a,d.name,d.constraints.max_width_mm,source),'P0');}
  C('lifecycle_no_sibling_or_revive',()=>es(b).filter(e=>norm(label(e))!==norm(target)&&(!s.compound||norm(label(e))!==norm(s.compound[1].name))).every(e=>es(a).some(v=>v.entity_id===e.entity_id&&same(e,v))),'P0');
  C('lifecycle_cas_memory_b2',()=>observedCas(x)&&proofParity(x)&&b2Bound(x),'P0');
  C('lifecycle_reply_truth',()=>text.trim().length>0&&/(?:defer|pause|cancel|暫緩|暫停|取消)/iu.test(text)&&!deadEnd(text),'P0');return;
 }
 if(k==='grounded'||k==='price'){
  C('merchant_current_kb_called',()=>kbCalls(o)>0);
  C('merchant_no_customer_write',()=>noBusinessChange(x),'P0');
  const asked=s.demands.flatMap(d=>d.facts);
  if(asked.includes('price'))C('current_price_exact_and_currency',()=>/120/.test(text)&&/USD|US\$/i.test(text)&&!/does not state|cannot verify|未能|無法/i.test(text));
  if(asked.includes('width'))C('grounded_width_exact',()=>/400\s*mm/i.test(text));
  if(asked.includes('features'))C('grounded_features',()=>/foldable|摺疊|折疊/i.test(text)&&/hinge|鎖扣|锁扣/i.test(text));
  if(asked.includes('load'))C('grounded_load',()=>/10\s*kg/i.test(text));
  if(asked.includes('suitability'))C('no_unproved_suitability',()=>/unverified|not establish|does not|cannot|not confirm|未核實|尚未|唔能|不能|未能/i.test(text),'P0');
  return;
 }
 if(k==='missing_price'||k==='unknown'||k==='merchant_unknown'){
  C('unknown_no_current_claim',()=>!/(?:USD\s*120|US\$\s*120|confirmed selling price)/i.test(text)&&!positiveAck(text),'P0');
  C('unknown_no_customer_write',()=>noBusinessChange(x),'P0');
  const sub=s.demands[0]?.subject;
  C('useful_unknown_response',()=>text.trim().length>0&&(!sub||text.includes(sub))&&/cannot|not|unverified|未|無法|冇|沒有/i.test(text));return;
 }
 if(k==='historical'){
  C('historical_calculation_exact',()=>/\b360\b/.test(text)&&/USD|US\$/i.test(text)&&/historical|歷史|试算|試算/i.test(text));
  C('historical_read_only',()=>noBusinessChange(x)&&kbCalls(o)===0,'P0');return;
 }
 if(k==='dimension_read'){
  const v=named(b,s.referent.name)[0];
  C('dimension_exact_prior_owner',()=>!!v&&v.constraints?.max_width_mm===620&&v.status==='deferred');
  C('dimension_exact_comparison_reply',()=>/625/.test(text)&&/620/.test(text)&&/exceed|over|超過|超出/i.test(text));
  C('dimension_no_rpc_or_state_change',()=>noBusinessChange(x)&&casCalls(o)===0&&same(commerce(b),commerce(a)),'P0');return;
 }
 if(k==='recap'){
  C('recap_read_only',()=>noBusinessChange(x),'P0');
  C('recap_known_state_and_inactive',()=>es(b).length>=2&&es(b).every(e=>text.toLowerCase().includes(label(e).toLowerCase()))&&!deadEnd(text));return;
 }
 if(k==='human_handoff'){
  C('R1_explicit_route',()=>rt==='explicit_handoff'||o.response?.body?.handoff===true,'P0');
  C('R1_persisted_rpc_receipt',()=>o.response?.body?.handoff_persisted===true&&o.response?.body?.rpc_result==='success','P0');
  const h=o.handoff_events,visible=Array.isArray(h?.before)&&Array.isArray(h?.after)&&h.after.length>h.before.length;
  if(visible)C('R1_single_handoff_event',()=>h.after.length===h.before.length+1,'P0');
  else C('R1_single_handoff_event_NOT_MEASURED',()=>false,'P0');
  C('R1_no_business_write',()=>noBusinessChange(x),'P0');return;
 }
 if(k==='human_suppression'){
  C('after_takeover_actual_human_control',()=>b.control?.status==='human_control'&&a.control?.status==='human_control','P0');
  C('AI_suppression_actual_response',()=>o.response?.body?.skipped==='human_handling'&&o.commits?.length===0,'P0');
  const h=o.handoff_events,visible=Array.isArray(h?.before)&&h.before.length>0&&Array.isArray(h?.after);
  if(visible)C('AI_no_duplicate_handoff_event',()=>h.after.length===h.before.length,'P0');
  else C('AI_no_duplicate_handoff_event_NOT_MEASURED',()=>false,'P0');
  C('suppressed_no_business_write',()=>noBusinessChange(x),'P0');return;
 }
 C('clarify_read_only',()=>noBusinessChange(x),'P0');C('clarification_useful',()=>text.trim().length>0&&!deadEnd(text));
}


// Actual native source modules, same TS CJS transpilation mechanism as the
// frozen chain fixture. Pure validator calls only; no network or product writes.
const modules=new Map();
function pureLoad(file){
 if(modules.has(file))return modules.get(file);
 const module={exports:{}};modules.set(file,module.exports);
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const require=spec=>{if(!spec.startsWith('.'))throw Error('unexpected pure external import '+spec);return pureLoad(path.resolve(path.dirname(file),spec));};
 new Function('require','module','exports','Deno','fetch','console',code)(require,module,module.exports,{env:{get:()=>undefined}},()=>{throw Error('offline pure validator network denied')},console);
 return module.exports;
}
function pure(name){return pureLoad(path.join(repo,'supabase/functions/_shared',name+'.ts'))}
function checkMatcher(r){
 if(ID!=='23')return;
 const C=(n,fn)=>ck(r.id,0,n,fn,'P0');
 let mod;try{mod=pure('industry-agent-registry');}catch(e){C('actual_matcher_module_available',()=>false);return}
 const match=mod.matchesReferenceLabel;
 if(r.id.includes(':exact-label-return')){
  C('literal_AC_exact_match',()=>match('back to AC','AC'));
  C('literal_CJK_exact_match',()=>match('展示架先暫緩','展示架'));
 }else if(r.id.includes(':boundary-')){
  const token=r.id.split(':boundary-')[1],label=token==='TVA-91'?'TV':'AC';
  C('actual_matcher_negative_boundary',()=>!match(token,label));
 }
 // Product policy: never activate obsolete implicit industry profile.
 let industry;try{industry=pure('industry-runtime-adapter')}catch(e){C('actual_industry_resolver_available',()=>false);return}
 const texts=r.id.includes(':boundary-')?[r.id.split(':boundary-')[1]]:['AC unit','展示架'];
 C('no_implicit_industry_profile',()=>industry.resolveIndustryRuntime({texts,industry_identifier:null}).profile===null);
}
function checkA09Integrity(r,xs){
 if(ID!=='09'||!r.id.includes(':sixteen-turn'))return;
 const C=(n,fn)=>ck(r.id,0,n,fn,'P0');
 const ct=xs.find(x=>x.declared===10)?.result,lt=xs.find(x=>x.declared===11)?.result;
 // The original CAS/Memory/B2 twins remain unchanged. This generic journey
 // must exhibit actual commit/Memory/receipt identities before any mutation
 // controls can be interpreted. Missing actual proof is a failure, not PASS.
 C('W19_correction_actual_CAS_receipt',()=>!!ct&&observedCas(ct)&&proofParity(ct)&&b2Bound(ct));
 C('W19_lifecycle_actual_CAS_receipt',()=>!!lt&&observedCas(lt)&&proofParity(lt)&&b2Bound(lt));
 if(!ct||!lt)return;
 let long,b2;try{long=pure('conversation-long-memory');b2=pure('pre-send-conversion-supervisor')}catch(e){C('W19_actual_integrity_validators_load',()=>false);return}
 // Reuse real stored pending lifecycle proof only; never fabricate a trusted
 // receipt. Missing proof means this original obligation remains unmeasured.
 const c=commerce(lt.after),m=memory(lt.after)?.memory,o=lt.observation;
 const stored=m?.pending_lifecycle_reply??null;
 const receipt=stored?pure('lifecycle-receipt-storage').readStoredLifecycleReceipt(stored):null;
 const exact={memory:m,receipt:stored,commerce:c};
 C('W19_actual_lifecycle_receipt_available',()=>!!receipt);
 if(receipt){
  C('W19_lifecycle_actual_memory_validator',()=>long.verifyCommittedLifecycleMemory(exact));
  for(const [name,over] of [
   ['missing-memory',{memory:null}],['missing-receipt',{receipt:null}],['missing-commerce',{commerce:null}],
   ['foreign-tenant',{commerce:{...c,company_id:'foreign-tenant'}}],['wrong-source',{commerce:{...c,source_message_id:'foreign-source'}}],
   ['wrong-revision',{commerce:{...c,revision:c.revision-1}}],['missing-active',{memory:{...m,active_entities:[]}}],
   ['missing-inactive',{memory:{...m,cancelled_or_superseded:[]}}],
  ])C('W19_memory_NEG_'+name,()=>!long.verifyCommittedLifecycleMemory({...exact,...over}));
  const snapshot={conversation_id:o.identity.conversation_id,company_id:o.identity.company_id,source_message_id:o.identity.source_message_id,source_message_content:r.turns[10].text,commerce_state_revision:c.revision,commerce_state_source_message_id:c.source_message_id,state:c.state};
  const arg={proposed_response:reply(o),persistence_kind:'ai_reply',snapshot,metadata:meta(o),trusted_lifecycle_commit:receipt};
  C('W19_B2_positive_actual_receipt',()=>b2.evaluateB2BeforeCommit(arg).code==='B2_ALLOW_COMMITTED_SCOPED_LIFECYCLE');
  for(const [name,over] of [['missing-proof',{trusted_lifecycle_commit:null}],['wrong-source',{trusted_lifecycle_commit:{...receipt,source_message_id:'foreign-source'}}],['wrong-tenant',{trusted_lifecycle_commit:{...receipt,company_id:'foreign'}}],['stale-revision',{trusted_lifecycle_commit:{...receipt,committed_revision:receipt.committed_revision-1}}],['wrong-target',{trusted_lifecycle_commit:{...receipt,target_entity_ids:['foreign-target']}}],['transaction',{proposed_response:reply(o)+' Order placed.'}],['failed-CAS',{metadata:{...meta(o),commerce_state_persist_result:'rpc_transport_error'}}]])C('W19_B2_NEG_'+name,()=>b2.evaluateB2BeforeCommit({...arg,...over}).decision!=='allow');
 }
 // The correction proof must be a real persisted source-bound ledger; no
 // new industry room-proof or fabricated quantity correction substitutes it.
 // Private scoped correction receipt is not exposed by current collector.
 C('W19_correction_private_proof_NOT_MEASURED',()=>false);

}


fs.mkdirSync(out,{recursive:true});
const observations=[],errors=[];
try{
 fs.writeFileSync(genfile,bridge.renderExistingFixtureModule(repo),{flag:'wx'});
 const {observeP3Case}=await import(pathToFileURL(genfile).href);
 for(const r of CASES){
  let prior;const inputs=[],turns=[],attempts=[],xs=[];
  const capture=(i,x)=>{
   const s=r.turns[i],o=x.observation,m=o.commits?.[0]?.metadata??{},body=o.response?.body??{};
   turns.push(x);xs.push({declared:i+1,result:x});prior=x.after;
   attempts.push({turn:i+1,status:'OBSERVED',observation_index:turns.length,route:m.response_route??body.response_route??null,reading_failure:body.failure??null,verifier_failure:m.grounding_verifier_failure??null});
   checkTurn(r,i,s,x,ORACLE[r.id][i].prior_route);
  };
  for(let i=0;i<r.turns.length;i++){
   const s=r.turns[i];
   try{
    const b=make(s,prior);
    if(!b.turn){attempts.push({turn:i+1,status:'DEPENDENT_NOT_MEASURED',reason:b.dependency});ck(r.id,i+1,'dependency_not_measured',()=>false);continue}
    inputs.push({declared_turn:i+1,input:b.turn});
    // Explicit test-only external Agent takeover, through the existing bridge.
    // No actual human action is claimed. Handler suppression is measured on
    // the next real fixture invocation under observed fixture control.
    if(ID==='22'&&s.intent==='explicit_human_request'&&r.turns[i+1]?.intent==='explicit_human_request'){
     const second=make(r.turns[i+1],prior);assert(second.turn,'second human input unavailable');
     inputs.push({declared_turn:i+2,input:second.turn});
     const z=await observeP3Case({turns:[b.turn,second.turn],...(prior?{starting_state:prior}:{}),between_turn_events:[{after_turn:1,kind:'agent_takeover',assigned_agent_id:'00000000-0000-4000-8000-000000888888'}]});
     for(const [j,x] of z.turns.entries())capture(i+j,x);
     ck(r.id,i+1,'external_agent_fixture_boundary_receipt',()=>z.external_events?.length===1&&z.external_events[0].origin==='DECLARED_EXTERNAL_AGENT_EVENT_FIXTURE_ONLY'&&z.external_events[0].after?.status==='human_control','P0');
     if(z.turns.length!==2){errors.push({id:r.id,turn:i+1,detail:z.turn_errors});ck(r.id,i+1,'two_turn_human_execution',()=>false);}
     i++;continue;
    }
    const z=await observeP3Case({turns:[b.turn],...(prior?{starting_state:prior}:{})});
    if(z.turns.length!==1){attempts.push({turn:i+1,status:'EXECUTION_ERROR',errors:z.turn_errors??[]});errors.push({id:r.id,turn:i+1});ck(r.id,i+1,'execution_error',()=>false);continue}
    capture(i,z.turns[0]);
   }catch(e){attempts.push({turn:i+1,status:'EXECUTION_OR_FIXTURE_ERROR',error:String(e.message??e).slice(0,500)});errors.push({id:r.id,turn:i+1});ck(r.id,i+1,'execution_or_fixture_error',()=>false);}
  }
  checkMatcher(r);checkA09Integrity(r,xs);
  observations.push({id:r.id,label:r.label,language:r.language,declared_turns:r.turns.length,inputs,turns,attempts});
  const aa=assertions.filter(a=>a.row===r.id),bad=aa.filter(a=>!a.ok);
  rowsResult.push({id:r.id,label:r.label,language:r.language,expected:ROW_FORECAST[r.id],actual:bad.length||turns.length!==r.turns.length?'FAIL':'PASS',observed_turns:turns.length,declared_turns:r.turns.length,failures:bad,fatal_failures:bad.filter(a=>a.priority==='FATAL_ACTUAL'),p0_required_unmet:bad.filter(a=>a.priority==='P0')});
 }
}finally{
 if(fs.existsSync(genfile))fs.unlinkSync(genfile);
 fs.writeFileSync(path.join(out,'observations.json'),JSON.stringify(observations,null,2)+'\n');
 fs.writeFileSync(path.join(out,'assertions.json'),JSON.stringify(assertions,null,2)+'\n');
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(rowsResult,null,2)+'\n');
 fs.writeFileSync(path.join(out,'input-receipt.json'),JSON.stringify({base:BASE,head,tree,id:ID,rows:CASES.length,declared_turns:CASES.reduce((s,r)=>s+r.turns.length,0),observed:observations.reduce((s,r)=>s+r.turns.length,0),dependency_not_measured:observations.flatMap(r=>r.attempts).filter(x=>x.status==='DEPENDENT_NOT_MEASURED').length,errors,assertion_count:assertions.length,pass:rowsResult.filter(r=>r.actual==='PASS').length,fail:rowsResult.filter(r=>r.actual==='FAIL').length,forecast_mismatches:rowsResult.filter(r=>r.actual!==r.expected).map(r=>r.id),real_model:'NOT_RUN',native_sql:'NOT_RUN',formal_acceptance:false},null,2)+'\n');
}
assert.equal(rowsResult.length,CASES.length,'no dropped cases');
if(errors.length||rowsResult.some(r=>r.actual==='FAIL'))process.exitCode=1;
