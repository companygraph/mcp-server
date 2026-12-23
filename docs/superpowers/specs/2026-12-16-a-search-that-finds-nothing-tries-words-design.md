# A search that finds nothing tries the words — design

> A visitor asks the chat on blust.ch about "we never drew a diagram", and the model holds an experience titled *We never drew a single diagram*. The chat searches in the default mode, a substring, finds nothing, and tells the visitor the model does not say it; asked again, it says so a second time. A search by words finds the entry, because every word of the question is in it. This makes `match: "text"` try the words when the substring finds nothing, and say that it did. Every search that finds something today answers as it does now, and a word the model does not hold still finds nothing.

Status: proposed on 2026-12-16 with the owner against this repository at `8b15949` (v0.82.0), from that conversation on chat.blust.ch, served at robertblust/mental-model `c941476`. The owner chose this repository over the chat's prompt, so that every client of every deployment is served by the fix, not one chat.

---

## 1. The gap

Since v0.26.0, `search` has three modes, and `text` is the default: a case-insensitive substring over an entity's name, tagline, fields, section text and table cells. `words`, the mode the search-by-words design added, holds every word of the query to its stem and needs them anywhere in the entity. That design kept the default at `text` and left the choice of mode to the client, and the chat's rule asks for the English words that carry the meaning, not for a mode.

The conversation of 2026-12-16 shows what that costs. The chat searched by substring for the visitor's words, "we never drew a diagram", and said its search found no matching entity. One word short of the title, the substring stands nowhere, and the answer is an empty page, the same answer the server gives for a thing the model does not hold: the live host at `c941476` answers so to that query in `text` mode. The chat read it as that, which is what the retrieval design asks an empty answer to mean, and told the visitor the model holds no such entry. A `words` search for the same query finds the experience, with its name, tagline, url and Achievements among the places it hit.

The two kinds of empty are the server's to tell apart, not the client's. A client that searched by substring and found nothing cannot know whether the words would have found something without a second call, and the chat shows that a client does not always make it. Every client of every deployment is in the same place: the sites' chats, an agent on claude.ai or ChatGPT, anyone's own agent. **What the change buys is that an empty answer from `search` means the words are not in the model, in any mode a client is likely to leave as it is.**

## 2. The fallback

When `match` is `text`, named or left out, and the substring finds no entity, the server runs the same query as `match: "words"`, with the same `type`, `owner`, `limit` and `cursor`, and answers with that. When the substring finds anything, nothing changes: the answer is the substring's, and the words are not searched. `name` and `words` never fall back. `name` is the way from a name to an id, and an answer that held anything but that name's entities would make a client take the wrong id. `words` has nowhere else to go.

The fallback keeps the empty answer for a thing the model does not hold. A query whose required stems occur nowhere finds nothing in `words` either, and the answer is then the empty page it is today, so the retrieval design's rule, that a query that matches nothing returns nothing, holds at the end of the fallback as it held at the start. A query in which no word survives the tokenizer, punctuation alone, is not refused as it would be in `words` mode: the caller asked for a substring, which has its answer, and the answer is the substring's empty page.

The fallback is not fuzzy matching, which was declined on 2026-09-21, and does not reopen it. Nothing is scored, ranked or guessed: `words` is deterministic and published, a word is in the entity as a stem or it is not, and the reason fuzziness was declined holds here as it did there.

## 3. The answer

An answer from the fallback is a `words` answer: `match` is `words`, `words` lists what the server read and searched for, `matched` names each place a required stem occurs, and the order is the one every mode shares, the entities whose name matched first, then type, name and address. It carries one new field, `fallback: true`, which says that the caller asked for a substring and the substring found nothing. The field is absent from every other answer, in every mode. `match` now names the mode that ran rather than repeating the argument, and the two differ only when `fallback` is there.

A client that wants the substring's answer alone has it: an answer with `fallback: true` is the substring's empty page, with what the words found beside it. A client that shows results says the right thing either way. The chat, in its own repository, may say in a later release that the visitor's words were found apart, but nothing here waits for it.

The output schema in `lib/schemas.mjs` gains `fallback` as an optional literal `true`, tied to `match` by a second refinement beside the first: `fallback` is present only when `match` is `words`. The first refinement, that `words` is present exactly when `match` is `words`, holds unchanged.

## 4. Paging

A cursor is an offset and the commit it was cut at, and carries no mode. A client that follows `page.nextCursor` repeats its own arguments, `match: "text"` or none, and the server runs the substring again. At one commit the substring finds nothing again, the fallback runs again, and the cursor's offset lands in the same list, so a walk neither repeats nor skips, as the interface document promises for every paged list. A served model never changes, so there is no commit at which the first page fell back and the second did not.

## 5. A break, named

The interface document counts an argument's meaning as part of the contract. `match: "text"` meant a substring and nothing else, and a call that found no substring answered an empty page. From this release, the same call can answer entities that hold no substring of the query. That is a change in what the argument means, and the release names it under its notes' `Interface` heading. Below 1.0 a minor release may break, and this one does so in the narrowest place it can: only a call whose answer was empty is answered differently, and the answer says so in its own field. Every call that found anything is answered as it was.

The default stays `text`. Making `words` the default was weighed and left: it would change the answer of every call that names no mode, including the many that find the right thing by substring today, for a gain the fallback already gives. The search-by-words design keeps the reason, and it stands.

## 6. The description and the interface document

The tool's description in `lib/tools.mjs` says in one clause that `text` tries the words when it finds nothing and answers with `fallback`. It stands at sixty words today, the most `test/descriptions.test.mjs` allows, so the clause takes the place of words already there. The `text` clause loses "is" and says "there" for "over the same", and the closing "then a listing" goes, since the interface document says what the order is past the first tier. The description then reads, in fifty-nine words:

> Find entities by words, substring or exact name. `match: "words"` needs every query word's stem in name, tagline, fields, sections or cells; `"text"` (default) a case-insensitive substring there, else the words, with `fallback`; `"name"` the exact canonical name. Optional `type`, `owner`, `limit`, `cursor`. Returns `results` with `id`, `title`, `type`, `matched`, `words` in words mode, and `page`, name matches first.

`docs/INTERFACE.md`'s `search` section says the same in a sentence after the one on `text`, says what `match` and `fallback` then carry, and states that `name` and `words` never fall back. It gains a third example under its own heading, "`search` falling back to `words`", written by `scripts/interface.mjs` from the worked example like every other, whose query finds nothing as a substring and something as words, so the example shows `fallback` beside `words` in a real answer.

A client that keeps a copy of the tool list, as ChatGPT and claude.ai do, reads the new description only after the list is refreshed. The fallback runs either way; only the description is stale until then.

## 7. Tests

`test/search.test.mjs` gains these cases, against a fixture the test builds, as the words cases do, so nothing waits on a re-pin of the reference instance. A `text` query that is a substring of one entity answers that entity alone, with no `fallback` and no `words`, the words never searched: the positive control that the fallback runs only on an empty answer. A `text` query whose words are all in one entity but never together, the shape of the chat's question, answers that entity with `match: "words"`, `words` and `fallback: true`, and the same query with `match` left out answers the same. The same query with `match: "name"` answers an empty page with no `fallback`. A query whose words are in no entity answers an empty page with `match: "text"` and no `fallback`, so a thing the model does not hold is still answered as one. A query of punctuation alone in `text` mode answers an empty page and is not refused. `type` and `owner` keep their filter through the fallback: a query whose words are only in an entity of another type answers empty. Following `page.nextCursor` on a fallback answer of more than one page walks the whole list once.

`test/schemas.test.mjs` holds the new refinement both ways: an answer with `fallback: true` and `match: "text"` is rejected, and one with `fallback: true`, `match: "words"` and `words` is accepted. `test/contract.test.mjs` gains a fallback case per fixture, parsed against the schema like every other. The shared deployment tests in `deploy/test/tools.mjs` gain one call in `text` mode whose substring the deployment's own snapshot does not hold and whose words it does, chosen from that snapshot at test time, so each deployment holds the fallback against the model it serves.

## 8. Files

`lib/model.mjs`: `search` runs the words when a `text` search answers no result and returns that answer with `fallback: true`, and the comment above `MATCHES` says so. `lib/schemas.mjs`: `fallback` and its refinement. `lib/tools.mjs`: the description. `scripts/interface.mjs`: the example. `docs/INTERFACE.md`, regenerated and with the sentence of §6. `types/`, rebuilt by `npm run build`. The test files named in §7.

## 9. Release and rollout

One release, the next minor after whatever `main` carries when this merges, with an `Interface` heading that names the break in §5. Each deployment then re-pins the server and nothing else: its content pin does not move, so no model is published by it. The chat needs no release, since it reaches the model through its host and the fallback is the host's; its rule, to search with the words that carry the meaning, stays true. The meta-model's retrieval design says an empty answer is the "no such thing" answer kept at the tool; it still is, and a line saying the default mode falls back to the words is owed to that document on its next touch, by whoever touches it.

Merging, the tag, the npm publish and the re-pins each wait for the owner's word.

## 10. Out of scope

The chat's second answer in that conversation, a "No" repeated without another search when the visitor asked again, is the chat's, and is left to its repository until it is known whether the fallback is enough. Ranking, similarity and typo tolerance, for the reason §2 gives. A fallback from `name`, for the reason §2 gives. Changing the default mode, for the reason §5 gives. A word the model does not hold, which no mode finds, and which is answered, as before, by the model's own pages.
