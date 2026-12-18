# -*- coding: utf-8 -*-
"""
Builds src/lib/nodes/genre-bank.json.

· GENRES and AUTHORS (their mechanics, signature devices, pitfalls, the elements of their universe) are EDITORIAL: written by hand below, with a weight from 0 to 1 that says how central a mechanic is. They are marked "source": "editorial".
· The PROFILES (sentence length, share of long and short sentences, spread, paragraph length, dialogue share, adverbs, passives, lexical diversity, first person) are MEASURED by the engine on public-domain texts (measured.json, made by scripts/_measure.ts + the dialogue/spread pass) and are marked "source": "measured" with the works they come from. An author without a measured work has "profile": null: nothing is invented — add a text and run this script again.
"""
import json, statistics, sys, datetime
M = json.load(open(sys.argv[1], encoding='utf8'))            # measured works (measure-works.ts, fixed 5,000-word windows)
OUT = sys.argv[2]
TODAY = datetime.date.today().isoformat()
KEYS = ['avgSentenceWords','longSentencePct','shortSentencePct','sentenceSpread','dialogueShare','adverbPer1000','passivePer1000','lexicalDiversityPct','firstPersonShare','sensoryPer1000','abstractPer1000']
PKEYS = ['avgParagraphWords','shortParagraphPct','paragraphSpread']          # from the raw paragraphs of the file
GUTENBERG = {'Works vol. 1 (tales)':2147,'Works vol. 2 (tales)':2148,'The Call of Cthulhu':68283,'Frankenstein':84,'Dracula':345,'The Picture of Dorian Gray':174,'The Turn of the Screw':209,'Jekyll and Hyde':43,'Wuthering Heights':768,'Jane Eyre':1260,'The Adventures of Sherlock Holmes':1661,'The Hound of the Baskervilles':2852,'The House on the Borderland':10002,'Metamorphosis':5200,'Moby Dick':2701,'Great Expectations':1400,'Pride and Prejudice':1342,'Don Quijote':2000}
slug = lambda s: ''.join(c for c in s.lower().replace('ë','e').replace('é','e').replace('í','i').replace('ó','o') if c.isalnum())
def r3(x): return round(x, 3)
def confidence(works, words):
    return 'high' if works >= 3 and words >= 100000 else 'medium' if words >= 40000 else 'low'
def measured(ws):
    """the MEASURED layer: mean and range of every metric (range = the works' means widened by half their spread across windows), the work's internal rhythm, and how much was measured"""
    if not ws: return None
    prof, spread = {}, {}
    for k in KEYS:
        mu = [w['mean'][k] for w in ws]; sd = [w['sdAcrossWindows'][k] for w in ws]
        prof[k] = {'mean': r3(statistics.mean(mu)), 'min': r3(min(m - 0.5 * d for m, d in zip(mu, sd))), 'max': r3(max(m + 0.5 * d for m, d in zip(mu, sd))), 'sd': r3(statistics.mean(sd))}
        spread[k] = r3(statistics.mean(sd))
    for k in PKEYS:
        v = [w['paragraphs'][k] for w in ws]
        prof[k] = {'mean': r3(statistics.mean(v)), 'min': r3(min(v)), 'max': r3(max(v)), 'sd': r3(statistics.pstdev(v)) if len(v) > 1 else 0}
    words = sum(w['sampleWords'] for w in ws)
    return {'source': 'measured', 'profile': prof, 'windowSpread': spread, 'confidence': confidence(len(ws), words), 'last_updated': TODAY,
            'sample': {'works': len(ws), 'sampleWords': words, 'windows': sum(w['windows'] for w in ws), 'windowWords': 5000},
            'source_texts': [{'author': w['author'], 'title': w['title'], 'year': w['year'], 'language': w['language'], 'gutenberg': GUTENBERG.get(w['title']), 'wordsInWork': w['wordsInWork']} for w in ws]}
def proxy(parts, note):
    """a PROXY for an author with no free text: the weighted mean of measured analogues, widened by a quarter, marked low-confidence and estimated"""
    ps = [(A[i]['measured'], w) for i, w in parts if A.get(i) and A[i]['measured']]
    if not ps: return None
    prof = {}
    for k in KEYS + PKEYS:
        mu = sum(p['profile'][k]['mean'] * w for p, w in ps) / sum(w for _, w in ps); half = max(abs(mu) * 0.25, 0.001)
        prof[k] = {'mean': r3(mu), 'min': r3(mu - half), 'max': r3(mu + half), 'sd': 0}
    return {'source': 'proxy', 'profile': prof, 'confidence': 'low', 'estimated_from': [{'author': i, 'weight': w} for i, w in parts], 'note': note, 'last_updated': TODAY}
# ---- mechanics: (id, es, en, what, weight) ----
G = {}
def genre(id, es, en, aliases, mech, elements, pitfalls, authors):
    G[id] = dict(id=id, name={'es': es, 'en': en}, aliases=aliases, authors=authors,
        editorial=dict(source='editorial', mechanics=[dict(id=m[0], name={'es': m[1], 'en': m[2]}, what=m[3], weight=m[4]) for m in mech], universe=elements, pitfalls=pitfalls))
genre('gothic_horror','Horror gótico','Gothic horror',['gótico','gotico','gothic','terror gótico','horror gótico','terror clásico','poe'],
 [('place_as_character','El lugar como personaje','Place as character','La casa, la ruina o el paisaje piensa, pesa y acecha: se describe con la causa del malestar, no solo con su aspecto.',0.9),
  ('dread_by_accumulation','Pavor por acumulación','Dread by accumulation','El miedo crece por detalles pequeños y repetidos con variación, no por un susto: cada escena añade una pieza.',0.85),
  ('unreliable_witness','Testigo poco fiable','Unreliable witness','El narrador o el protagonista duda de lo que ve; el lector no sabe si es locura o hecho.',0.7),
  ('inherited_secret','Secreto heredado','Inherited secret','El pasado de una casa o una familia empuja el presente: cartas, retratos, una deuda antigua.',0.7),
  ('single_effect','Efecto único','Single effect','Cada escena y cada frase sirven a una sola impresión final; lo que no suma se corta.',0.6),
  ('restrained_archaism','Arcaísmo contenido','Restrained archaism','Un registro solemne, con vocabulario antiguo escaso y exacto; el exceso de palabras raras rompe el hechizo.',0.5)],
 ['casa en ruinas','retrato que cambia','carta o diario','tormenta','cripta o sótano','herencia o maldición','espejo','enfermedad','niebla','campanas','sombra en la ventana','biblioteca cerrada'],
 ['tópicos de adjetivos oscuros apilados','cierre de cada capítulo con un presagio','describir la emoción en vez de causarla'],['poe','shelley','stoker','stevenson','emilybronte','james','wilde','jackson'])
genre('cosmic_horror','Horror cósmico','Cosmic horror',['cósmico','cosmico','lovecraft','weird fiction','horror cósmico','lovecraftiano'],
 [('indifferent_cosmos','Cosmos indiferente','Indifferent cosmos','Lo terrible no odia ni quiere nada: es enorme e indiferente, y eso es lo que aplasta al personaje.',0.9),
  ('gradual_revelation','Revelación gradual','Gradual revelation','Se junta un rompecabezas de documentos y testimonios; la verdad llega por fragmentos y casi nunca se muestra entera.',0.85),
  ('scholar_narrator','Narrador erudito','Scholar narrator','Un hombre racional, documentado, que cuenta tarde y por escrito, y cuyo método se rompe.',0.7),
  ('the_unnameable','Lo indescriptible','The unnameable','La palabra falla: la descripción se niega con precisión (colores que no existen, geometrías imposibles).',0.7),
  ('forbidden_knowledge','Saber prohibido','Forbidden knowledge','Saber es el castigo: cada dato sube el coste.',0.65),
  ('deep_time','Tiempo profundo','Deep time','Lo humano es un instante en una escala de eones; los restos antiguos lo demuestran.',0.55)],
 ['libro prohibido','isla o ciudad sumergida','culto antiguo','ruina ciclópea','sueños compartidos','expedición científica','geometría imposible','manuscrito hallado'],
 ['adjetivos de horror en cadena sin objeto concreto','explicar el monstruo','monstruo que habla y razona como un villano'],['lovecraft','hodgson','poe'])
genre('psychological_horror','Horror psicológico','Psychological horror',['psicológico','psicologico','locura','obsesión','obsesion','narrador obsesivo'],
 [('obsessive_voice','Voz obsesiva','Obsessive voice','Primera persona que justifica, insiste, repite con intención y se delata sola.',0.9),
  ('ambiguity','Ambigüedad sostenida','Sustained ambiguity','Hasta el final cabe la explicación racional y la sobrenatural.',0.8),
  ('perception_slip','Percepción que se desliza','Perception slip','Lo cotidiano se vuelve extraño por un cambio mínimo de detalle o de tiempo verbal.',0.7),
  ('confession_frame','Marco de confesión','Confession frame','Se escribe ante un tribunal, un médico o un lector imaginado; el marco da urgencia.',0.6),
  ('guilt_object','Objeto de culpa','Guilt object','Un objeto concentra la culpa (el corazón, el cuadro, el espejo) y vuelve.',0.55)],
 ['latido o reloj','habitación cerrada','ojo','espejo','carta no enviada','habitación vecina'],['explicar la locura con un diagnóstico','remate de giro tramposo'],['poe','james','kafka','jackson'])
genre('mystery','Misterio y detectives','Mystery & detective',['misterio','detective','policíaco','policiaco','novela negra','crimen','whodunit'],
 [('fair_clues','Pistas limpias','Fair clues','Todo lo que resuelve el caso está a la vista del lector antes del final, escondido en lo trivial.',0.9),
  ('observer_narrator','Narrador testigo','Observer narrator','Un compañero narra y se asombra; el genio queda a distancia y se explica tarde.',0.6),
  ('closed_circle','Círculo cerrado','Closed circle','Pocos sospechosos con móvil y coartada verosímiles.',0.65),
  ('deduction_scene','Escena de deducción','Deduction scene','La explicación es un acto dramático con público y con riesgo.',0.7),
  ('red_herring','Pista falsa','Red herring','Una línea plausible y falsa sostiene la tensión y se desmonta con elegancia.',0.65)],
 ['carta anónima','coartada','arma','testamento','habitación cerrada','huella','sirviente que sabe'],['solución que depende de un dato oculto al lector','confesión sin deducción'],['doyle'])
genre('romance_drama','Drama de costumbres y romance','Drama of manners & romance',['romance','amor','costumbres','drama','novela sentimental','realismo social'],
 [('social_pressure','Presión social','Social pressure','La clase, el dinero y la reputación cierran los caminos del deseo.',0.85),
  ('dialogue_as_duel','Diálogo como duelo','Dialogue as duel','Cada conversación es un combate de ingenio donde se revela el carácter.',0.8),
  ('misread_signs','Signos mal leídos','Misread signs','Los personajes se equivocan sobre los demás y sobre sí mismos; la historia corrige.',0.75),
  ('free_indirect','Estilo indirecto libre','Free indirect style','El narrador se desliza dentro de la conciencia del personaje sin avisar.',0.55),
  ('earned_union','Final ganado','Earned resolution','El desenlace es la consecuencia de haber cambiado, no un premio.',0.6)],
 ['baile','carta','herencia','finca o casa señorial','visita','paseo','matrimonio concertado'],['sentimentalismo explicado','coincidencias que resuelven el conflicto'],['austen','charlottebronte','dickens','emilybronte'])
genre('historical','Novela histórica','Historical fiction',['histórica','historica','historical','época','epoca'],
 [('lived_detail','Detalle vivido','Lived detail','La época se siente en lo cotidiano (comida, ropa, oficio, miedo), no en el resumen de hechos.',0.9),
  ('private_in_public','Lo privado dentro de lo público','Private within public','Un acontecimiento histórico se vive desde una cocina, un taller o una cama.',0.85),
  ('anachronism_guard','Guardia contra el anacronismo','Anachronism guard','Léxico, ideas y actitudes ajustados a la época.',0.6),
  ('real_and_invented','Real e inventado','Real and invented','Personajes reales y ficticios se cruzan sin que los hechos conocidos se traicionen.',0.65)],
 ['taller','carta','campamento','corte','mercado','retrato','guerra vista desde abajo','documento hallado'],['conferencia en vez de escena','nombres y fechas encadenados como un manual','el narrador explica lo que el personaje ya sabe'],['cervantes','dickens'])
genre('science_fiction','Ciencia ficción','Science fiction',['ciencia ficción','ciencia ficcion','sci-fi','scifi','ciberpunk','distopía','distopia'],
 [('novum','El novum','The novum','Una sola idea nueva que cambia las reglas y se explora hasta sus consecuencias humanas.',0.9),
  ('worldbuilding_by_friction','Mundo por fricción','Worldbuilding by friction','El mundo se muestra por lo que cuesta, estorba o se dice mal, no por exposición.',0.8),
  ('human_stakes','Apuesta humana','Human stakes','La tecnología importa por lo que le hace a una persona concreta.',0.8),
  ('rule_consistency','Reglas coherentes','Rule consistency','Lo imposible tiene reglas y no se rompen para salir del apuro.',0.6)],
 ['nave','colonia','máquina que decide','archivo','frontera','clon o copia','tiempo que se pliega'],['info-dump','tecnicismos sin consecuencia','giro que anula las reglas'],['shelley','kafka'])
genre('fantasy','Fantasía','Fantasy',['fantasía','fantasia','fantasy','épica','epica','mitológico','mitologico'],
 [('mythic_depth','Hondura mítica','Mythic depth','Hay una historia más vieja que la que se cuenta, y se asoma en nombres, canciones y ruinas.',0.8),
  ('costly_magic','Magia con coste','Costly magic','Lo extraordinario cuesta algo y tiene límites claros.',0.75),
  ('journey_structure','Estructura de viaje','Journey structure','El camino pone a prueba y cambia a quien lo hace.',0.65),
  ('place_names','Nombres de lugar vividos','Lived place-names','El mapa se siente por historias de sitios, no por listas.',0.5)],
 ['mapa','espada o reliquia','bosque antiguo','maestro','profecía','criatura','ciudad perdida'],['nombres inventados sin peso','profecía que sustituye a la decisión'],['melville'])
genre('magical_realism','Realismo mágico','Magical realism',['realismo mágico','realismo magico','magical realism','real maravilloso'],
 [('flat_marvel','Lo maravilloso dicho con calma','Marvel told flat','Lo extraordinario se narra con el mismo tono que lo cotidiano; nadie se asombra.',0.95),
  ('generational_time','Tiempo de generaciones','Generational time','El tiempo es circular o heredado; los hechos se repiten con variación.',0.7),
  ('collective_voice','Voz colectiva','Collective voice','El pueblo o la familia como sujeto que recuerda.',0.6),
  ('political_undertow','Corriente política','Political undertow','La historia colectiva atraviesa lo íntimo.',0.55)],
 ['pueblo','casa familiar','lluvia o plaga','retrato','muertos que vuelven','objeto con memoria'],['rareza gratuita','explicación del prodigio'],['kafka','cervantes'])
genre('adventure','Aventura','Adventure',['aventura','adventure','viaje','mar'],
 [('goal_and_obstacle','Meta y obstáculo','Goal and obstacle','Cada capítulo pone un obstáculo concreto ante una meta clara.',0.85),('vivid_set_pieces','Escenas de gran formato','Vivid set pieces','Secuencias de acción con geografía clara.',0.8),('digression_texture','Digresión con textura','Textured digression','El mundo del oficio (barco, caza, caza de ballenas) da cuerpo.',0.5)],
 ['barco','tormenta','mapa','isla','tesoro','persecución'],['acción sin geografía','coincidencias salvadoras'],['melville','doyle','cervantes'])
genre('literary_fiction','Ficción literaria','Literary fiction',['literaria','literary','novela de personajes'],
 [('interiority','Interioridad','Interiority','La acción importa por lo que cambia dentro de alguien.',0.85),('subtext','Subtexto','Subtext','Lo importante se dice de lado.',0.8),('image_system','Sistema de imágenes','Image system','Unas pocas imágenes vuelven y cambian de sentido.',0.65)],
 ['objeto recurrente','habitación','viaje','carta'],['frase bonita sin función','explicar el tema'],['kafka','dickens','austen'])
genre('absurdist','Absurdo y alegoría','Absurd & allegory',['absurdo','kafkiano','alegoría','alegoria'],
 [('flat_logic','Lógica fría','Cold logic','Lo imposible se trata con el lenguaje exacto de la burocracia o la rutina.',0.9),('no_explanation','Sin explicación','No explanation','Nunca se aclara por qué ocurre; solo qué hace a la persona.',0.85)],
 ['oficina','familia','juicio','transformación'],['moraleja'],['kafka'])
genre('thriller','Thriller','Thriller',['thriller','suspense','intriga'],
 [('ticking_clock','Cuenta atrás','Ticking clock','Una fecha o un límite aprieta cada escena.',0.8),('information_gap','Hueco de información','Information gap','El lector sabe algo que el personaje no, o al revés, y duele.',0.8),('chapter_hooks','Ganchos de capítulo','Chapter hooks','Cada capítulo cierra con una pregunta nueva, no con la misma.',0.6)],
 ['persecución','secreto','identidad falsa','archivo'],['giro que no estaba sembrado','ganchos repetidos'],['doyle','stoker'])
# ---- authors ----
A = {}
def author(id, name, langs, genres, mech, sig, avoid, works=None):
    ws = [w for w in M if slug(w['author']).startswith(slug(name)[:6])]
    A[id] = dict(id=id, name=name, languages=langs, genres=genres,
        editorial=dict(source='editorial', mechanics=mech, signature=sig, avoid=avoid), measured=measured(ws), proxy=None)
author('poe','Edgar Allan Poe',['en'],{'gothic_horror':0.9,'psychological_horror':1.0,'mystery':0.5},
 ['obsessive_voice','single_effect','confession_frame','guilt_object','perception_slip'],
 ['primera persona que se delata','repetición rítmica deliberada (no tic) que sube la tensión','objeto-símbolo (corazón, cuervo, ojo)','muerte bella y entierro prematuro','final que cierra el efecto, no explica'],
 ['presagios genéricos','explicar el miedo'])
author('lovecraft','H. P. Lovecraft',['en'],{'cosmic_horror':1.0,'gothic_horror':0.4},
 ['indifferent_cosmos','gradual_revelation','scholar_narrator','the_unnameable','forbidden_knowledge','deep_time'],
 ['documentos y testimonios ensamblados','adjetivación de lo indescriptible con detalle exacto','arquitectura imposible','ritmo de frase largo y acumulativo','narrador que ya no confía en su cordura'],
 ['monstruo explicado','pavor sin objeto concreto'])
author('shelley','Mary Shelley',['en'],{'gothic_horror':0.7,'science_fiction':0.8},['place_as_character','forbidden_knowledge','confession_frame'],['relatos enmarcados (carta dentro de carta)','la criatura como voz moral','paisaje sublime que refleja el ánimo'],['sermón moral explícito'])
author('stoker','Bram Stoker',['en'],{'gothic_horror':0.8,'thriller':0.5},['dread_by_accumulation','place_as_character','inherited_secret'],['novela epistolar y de diarios','amenaza que se documenta','grupo que se organiza contra el mal'],['coincidencias de coordinación'])
author('stevenson','Robert Louis Stevenson',['en'],{'gothic_horror':0.6,'psychological_horror':0.8,'adventure':0.5},['single_effect','unreliable_witness','confession_frame'],['revelación diferida en un documento final','ciudad como laberinto moral','economía de frase'],[])
author('wilde','Oscar Wilde',['en'],{'gothic_horror':0.5,'literary_fiction':0.7,'romance_drama':0.4},['guilt_object','dialogue_as_duel','image_system'],['diálogo epigramático','objeto que carga la culpa (el retrato)','esteticismo'],['aforismo sin personaje'])
author('james','Henry James',['en'],{'psychological_horror':0.9,'gothic_horror':0.6,'literary_fiction':0.8},['unreliable_witness','ambiguity','perception_slip'],['marco de manuscrito encontrado','ambigüedad total entre fantasma y locura','sintaxis envolvente'],['aclarar la ambigüedad'])
author('emilybronte','Emily Brontë',['en'],{'gothic_horror':0.7,'romance_drama':0.8},['place_as_character','inherited_secret','social_pressure'],['relato dentro del relato con testigo interpuesto','paisaje y pasión como una sola fuerza','dos generaciones en espejo'],['edulcorar la crueldad'])
author('charlottebronte','Charlotte Brontë',['en'],{'romance_drama':0.9,'gothic_horror':0.4},['interiority','dialogue_as_duel','inherited_secret'],['confesión directa al lector','secreto en el ático','pasión contenida por la moral'],[])
author('doyle','Arthur Conan Doyle',['en'],{'mystery':1.0,'adventure':0.6,'thriller':0.5},['fair_clues','observer_narrator','deduction_scene','red_herring','closed_circle'],['narrador asombrado (Watson)','deducción como espectáculo','caso en un marco de lugar vivido'],['solución con datos ocultos'])
author('hodgson','William Hope Hodgson',['en'],{'cosmic_horror':0.9,'gothic_horror':0.6},['indifferent_cosmos','deep_time','the_unnameable'],['manuscrito hallado','visión de eones','asedio a una casa'],[])
author('kafka','Franz Kafka',['de','en'],{'absurdist':1.0,'psychological_horror':0.6,'magical_realism':0.5},['flat_logic','no_explanation'],['premisa imposible tratada con calma administrativa','frase larga que razona sin salida','la familia y la oficina como tribunal'],['moraleja','explicación'])
author('melville','Herman Melville',['en'],{'adventure':0.8,'literary_fiction':0.8,'fantasy':0.3},['goal_and_obstacle','digression_texture','vivid_set_pieces'],['digresión enciclopédica como cuerpo','narrador testigo','monomanía'],[])
author('dickens','Charles Dickens',['en'],{'romance_drama':0.7,'literary_fiction':0.7,'historical':0.5},['social_pressure','image_system','lived_detail'],['galería de personajes con rasgo exagerado','ciudad como organismo','humor y sentimiento mezclados'],['sentimentalismo sin fricción'])
author('austen','Jane Austen',['en'],{'romance_drama':1.0,'literary_fiction':0.7},['dialogue_as_duel','free_indirect','misread_signs','social_pressure','earned_union'],['estilo indirecto libre','ironía del narrador','diálogo que revela la clase'],[])
author('cervantes','Miguel de Cervantes',['es'],{'adventure':0.8,'historical':0.7,'literary_fiction':0.8,'magical_realism':0.3},['goal_and_obstacle','dialogue_as_duel','real_and_invented'],['metaficción','diálogo como motor','parodia de género con ternura'],[])
# authors without a measured work: mechanics only (editorial), profile null
author('jackson','Shirley Jackson',['en'],{'gothic_horror':0.8,'psychological_horror':0.9},['place_as_character','ambiguity','unreliable_witness'],['casa que ya es del personaje','normalidad doméstica que se tuerce','narrador que desea pertenecer'],[])
author('king','Stephen King',['en'],{'psychological_horror':0.6,'thriller':0.6,'fantasy':0.4},['dread_by_accumulation','chapter_hooks','lived_detail'],['pueblo como coro','lo ordinario de marca y detalle','el monstruo como metáfora del trauma'],[])
author('garciamarquez',u'Gabriel García Márquez',['es'],{'magical_realism':1.0,'historical':0.6},['flat_marvel','generational_time','collective_voice','political_undertow'],['primera frase que comprime el tiempo','prodigio dicho con calma','repetición de nombres con variación'],[])
author('borges','Jorge Luis Borges',['es'],{'literary_fiction':0.8,'fantasy':0.6,'mystery':0.5},['gradual_revelation','forbidden_knowledge','image_system'],['reseña de un libro que no existe','laberinto y espejo','erudición como ficción'],[])
author('cortazar',u'Julio Cortázar',['es'],{'magical_realism':0.6,'psychological_horror':0.6,'literary_fiction':0.8},['perception_slip','ambiguity','image_system'],['irrupción de lo fantástico en lo doméstico','ruptura de la persona narrativa','juego de estructura'],[])
author('perezreverte',u'Arturo Pérez-Reverte',['es'],{'historical':0.9,'adventure':0.8,'thriller':0.6},['lived_detail','private_in_public','goal_and_obstacle'],['diálogo seco y cínico','erudición al servicio de la acción','oficio y código de honor'],[])
author('zafon',u'Carlos Ruiz Zafón',['es'],{'gothic_horror':0.8,'mystery':0.7,'historical':0.6},['place_as_character','inherited_secret','dread_by_accumulation'],['ciudad gótica','libro dentro del libro','narrador que recuerda'],[])
author('eco','Umberto Eco',['it','es'],{'mystery':0.8,'historical':0.9},['fair_clues','real_and_invented','lived_detail'],['biblioteca como laberinto','semiótica como pista','erudición convertida en trama'],[])
author('tolkien','J. R. R. Tolkien',['en'],{'fantasy':1.0,'adventure':0.8},['mythic_depth','costly_magic','journey_structure','place_names'],['canciones y genealogías como hondura','toponimia con historia','la corrupción del poder'],[])
author('leguin','Ursula K. Le Guin',['en'],{'fantasy':0.8,'science_fiction':0.9},['novum','worldbuilding_by_friction','human_stakes'],['antropología imaginaria','lenguaje como mundo','equilibrio y coste'],[])
author('dick','Philip K. Dick',['en'],{'science_fiction':0.9,'psychological_horror':0.5},['novum','perception_slip','human_stakes'],['realidad que se desmorona','el hombre corriente ante lo inverosímil','paranoia sostenida'],[])
author('christie','Agatha Christie',['en'],{'mystery':1.0},['fair_clues','closed_circle','red_herring','deduction_scene'],['sospechosos limitados','la clave en lo trivial','revelación en reunión'],[])
author('chandler','Raymond Chandler',['en'],{'mystery':0.8,'thriller':0.6},['information_gap','observer_narrator'],['símil seco','ciudad como tono','detective moral'],[])
author('mccarthy','Cormac McCarthy',['en'],{'literary_fiction':0.8,'adventure':0.5,'psychological_horror':0.4},['interiority','vivid_set_pieces','image_system'],['sin comillas, polisíndeton','paisaje como sentencia','violencia sin comentario'],[])
# more genres, contemporary and sub-genres: editorial mechanics for now; a measured profile appears when an author who belongs to them has a text
genre('weird_fiction','Weird fiction','Weird fiction',['weird fiction','weird','ficcion extraña','ficción extraña','lo raro'],
 [('wrongness','Lo que no encaja','Wrongness','Un detalle que no encaja desequilibra una realidad creíble y no se corrige nunca.',0.9),('mundane_collapse','Lo cotidiano que cede','Mundane collapse','La rutina se agrieta sin aviso: el horror llega por la logística.',0.75),('unresolved_end','Final abierto','Unresolved end','Sin explicación ni exorcismo: queda la marca.',0.7),('lyrical_dread','Pavor lírico','Lyrical dread','Prosa bella al servicio de lo inquietante.',0.5)],
 ['edificio imposible','objeto sin origen','pueblo sin mapa','sonido sin fuente','habitante de más'],['monstruo que se explica','lista de rarezas sin consecuencia'],['lovecraft','hodgson','kafka','borges'])
genre('new_weird','New weird','New weird',['new weird','nuevo weird','weird urbano'],
 [('city_as_organism','Ciudad como organismo','City as organism','La ciudad es un cuerpo con biología rara que se describe con precisión clínica.',0.85),('hybrid_logic','Lógica híbrida','Hybrid logic','Ciencia, magia y burocracia conviven sin jerarquía.',0.75),('body_horror_texture','Textura corporal','Body-horror texture','Lo orgánico y lo mecánico se mezclan en lo cotidiano.',0.65)],
 ['ciudad viva','criatura burocrática','facción de ciencia y culto','ruina biológica'],['rareza por rareza','mundo sin fricción humana'],[])
genre('domestic_noir','Domestic noir','Domestic noir',['domestic noir','thriller doméstico','thriller domestico','suspense doméstico'],
 [('unreliable_insider','Alguien de dentro que no es fiable','Unreliable insider','La narradora vive el peligro desde la casa y no sabe a quién creer, ni a sí misma.',0.9),('slow_reveal_of_spouse','Revelación lenta del otro','Slow reveal of the partner','La persona más cercana se vuelve ilegible capítulo a capítulo.',0.75),('dual_timeline','Doble línea temporal','Dual timeline','Antes y después se alternan para sembrar y cobrar.',0.65)],
 ['cocina','dormitorio','teléfono','coche','vecino','terapia'],['giro final que no estaba sembrado','explicar la trampa'],[])
genre('noir','Novela negra','Noir',['noir','novela negra','hardboiled','negra'],
 [('moral_fatigue','Fatiga moral','Moral fatigue','Quien investiga sabe que ganar no limpia nada.',0.8),('city_voice','La voz de la ciudad','City voice','El narrador habla con símil seco y la ciudad es un estado de ánimo.',0.8),('corruption_web','Red de corrupción','Corruption web','El caso se abre hacia arriba: poder, dinero, favores.',0.7)],
 ['bar','despacho','lluvia','cliente','policía comprado','archivo'],['símil gratuito','detective invulnerable'],['chandler'])
genre('southern_gothic','Gótico sureño','Southern gothic',['gótico sureño','gotico sureño','southern gothic'],
 [('decay_and_grotesque','Decadencia y grotesco','Decay and grotesque','Lo decrépito y lo deforme dicen la verdad moral del lugar.',0.85),('violence_without_comment','Violencia sin comentario','Violence without comment','Lo atroz se cuenta con frase llana.',0.7),('religion_and_guilt','Religión y culpa','Religion and guilt','La fe como herida y lenguaje.',0.7)],
 ['porche','río','iglesia','finca en ruina','predicador','cacería'],['folclore de postal'],['mccarthy'])
# proxies: authors with no free text, estimated from measured analogues — low confidence, always marked
A['jackson']['proxy'] = proxy([('james', 0.7), ('emilybronte', 0.3)], 'psychological ghost prose: closest measured analogues')
A['christie']['proxy'] = proxy([('doyle', 1.0)], 'classic detective prose: closest measured analogue')
A['chandler']['proxy'] = proxy([('doyle', 1.0)], 'detective prose with more dialogue and first person than the analogue: read as a floor, not a target')
A['borges']['proxy'] = proxy([('kafka', 0.5), ('poe', 0.5)], 'long precise sentences, fantastical premise: Kafka and Poe as analogues')
A['cortazar']['proxy'] = proxy([('kafka', 1.0)], 'domestic fantastic: Kafka as a rough analogue')
A['zafon']['proxy'] = proxy([('stoker', 0.5), ('emilybronte', 0.5)], 'gothic narrative with mystery: Stoker and Brontë as analogues')
A['eco']['proxy'] = proxy([('melville', 0.5), ('doyle', 0.5)], 'erudite digression plus detective plot: Melville and Doyle as analogues')
# the genre's measured layer: the measured works of the authors who belong to it
for g in G.values():
    ws = [w for aid in g['authors'] if A.get(aid) and A[aid]['measured'] for w in M if slug(w['author']).startswith(slug(A[aid]['name'])[:6])]
    g['measured'] = measured(ws)
bank = dict(version=2, last_updated=TODAY, layers={'editorial': 'mechanics, weights, devices, pitfalls, universe: written by hand', 'measured': 'profile numbers: measured by the engine on public-domain texts in fixed 5,000-word windows', 'proxy': 'estimated from measured analogues: low confidence, marked'},
            metrics=KEYS + PKEYS, genres=list(G.values()), authors=list(A.values()))
json.dump(bank, open(OUT, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('géneros', len(G), '| autores', len(A), '| medidos', sum(1 for a in A.values() if a['measured']), '| proxy', sum(1 for a in A.values() if a['proxy']), '| sin perfil', sum(1 for a in A.values() if not a['measured'] and not a['proxy']), '| tamaño', len(json.dumps(bank, ensure_ascii=False)) // 1024, 'KB')
