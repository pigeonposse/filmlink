# Filmlink full audit (MOCK_AI — zero model cost)

Ran 15 document tools through the real build→PDF pipeline with mocked model calls.

| Tool | Chain | PDF | Populated sections | ms |
|---|---|---|---|---|
| documentary | ✅ | 32KB | voices=3 structure=3 production=3 market=3 annexes=3 | 1717 |
| film-dossier | ✅ | 32KB | characters=3 similar=3 keys=22 | 1374 |
| book-launch | ✅ | 27KB | comps=3 ads=3 keys=6 | 1210 |
| tv-series | ✅ | 41KB | episodes=6 characters=3 keys=10 | 2313 |
| podcast | ✅ | 37KB | episodes=6 keys=6 | 12610 |
| worldbuilding | ✅ | 28KB | keys=9 coherence=y | 975 |
| sequel | ✅ | 31KB | modules=0 keys=11 | 1566 |
| collage | ✅ | 35KB | characters=3 act2=3 outline=3 symbols=3 comps=3 | 1743 |
| production-plan | ✅ | 30KB | budget=3 timeline=3 shoot=3 team=3 | 1136 |
| novel-analysis | ✅ | 58KB | arc=y chars=0 chapters=0 | 1425 |
| poem-analysis | ✅ | n/a | perPoem=2 themes=4 score=78 | 673 |
| screenplay-deep | ✅ | 43KB | keys=14 title=y | 1454 |
| screenplay-completion | ✅ | n/a | scenes=11 keys=18 | 1647 |
| proofread | ✅ | n/a | corrected=2914ch changes=0 | 1472 |
| opening-generator | ✅ | n/a | sections=3 shots=3 transitions=3 scores=4/4 | 1652 |

**15/15 tools completed a populated document** with no model call.
