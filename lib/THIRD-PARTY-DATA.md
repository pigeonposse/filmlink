# Third-party language data

The correction engine ships word data derived from public resources. Keep this notice with any redistribution.

| File | Source | Licence |
|---|---|---|
| `src/lib/nodes/lang-data.json` — stop words | [stopwords-iso](https://github.com/stopwords-iso/stopwords-iso) | MIT |
| `src/lib/nodes/lang-data.json` — common and known words | [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer | code Apache-2.0; the data merges several corpora under their own licences (CC BY-SA 4.0 and others) — review before commercial redistribution |
| `src/lib/nodes/lemma-pos.json` — lemma and part of speech | [Universal Dependencies](https://universaldependencies.org/) treebanks: Spanish GSD (CC BY-SA 4.0), Spanish AnCora (CC BY 4.0), English EWT (CC BY-SA 4.0), French GSD (CC BY-SA 4.0), Portuguese Bosque and GSD (CC BY-SA 4.0), German GSD (CC BY-SA 4.0), Italian PUD (CC BY-SA 3.0) | derived tables are shared under CC BY-SA 4.0 with attribution |

Not used on purpose: NRC Emotion Lexicon and the Italian ISDT/VIT treebanks (non-commercial licences), FreeLing (AGPL), CoreNLP (GPL).
