/**
 * ai-mock.ts — Smart mock for callClaude during API pipeline testing
 *
 * Detects what type of analysis is being requested from the prompt
 * and returns a valid, complete JSON response.
 * This allows the full API pipeline to run (route → service → PDF generator)
 * without calling the Anthropic API.
 *
 * Enable by setting MOCK_AI=true in .env.local
 */

// ── Screenplay Analysis ────────────────────────────────────────────────────────

const SCREENPLAY_P1 = {
  title: "Uno de los Nuestros",
  format_type: "spec",
  act_structure: {
    act1_pages: "páginas 1–22",
    midpoint: "página ~42",
    act2_pages: "páginas 22–68",
    act3_pages: "páginas 68–85",
    notes: "Estructura clásica de tres actos con un giro de misterio sobrenatural. El catalizador llega tarde (p.27), comprimiendo el Acto II-A."
  },
  characters: [
    { name: "RODRI", dialogue_count: 87, screen_time: "Heavy", role: "Protagonist", arc: "Periodista desencantado que hereda el piso de su abuela y descubre una conspiración sobrenatural. Evoluciona de escéptico pasivo a investigador activo." },
    { name: "NOVIA", dialogue_count: 34, screen_time: "Medium", role: "Supporting", arc: "Pareja que aporta normalidad frente al mundo oculto que invade la vida de Rodri." },
    { name: "PEDRO / AMIGO", dialogue_count: 22, screen_time: "Medium", role: "Supporting", arc: "Función de alivio cómico y anclaje realista." },
    { name: "PORTERO", dialogue_count: 18, screen_time: "Light", role: "Antagonist", arc: "Vigilante de la Orden. Amabilidad perturbadora como máscara de una amenaza real." },
    { name: "VECINA JOVEN", dialogue_count: 12, screen_time: "Light", role: "Supporting", arc: "Posible aliada o agente de la Orden, su lealtad es ambigua." },
    { name: "HOMBRE MAYOR", dialogue_count: 4, screen_time: "Light", role: "Supporting", arc: "Miembro de la Orden en 1935, abre el marco histórico del guion." }
  ],
  strengths: [
    "Apertura atmosférica y potente: la ceremonia de resurrección en el Museo del Prado en 1935 establece la mitología del mundo con economía visual.",
    "El contraste tonal entre la burocracia cotidiana (oficina, mudanza) y lo sobrenatural genera tensión sostenida.",
    "El artefacto del cuaderno alquímico del abuelo funciona como MacGuffin bien plantado.",
    "El portero como figura de amenaza velada es uno de los mejores aciertos del guion."
  ],
  weaknesses: [
    "El catalizador llega en la escena 027, demasiado tarde para un guion de estas características. Debe ocurrir antes de la p.15.",
    "La Orden de la Estrella Negra se explica mediante bloque de texto expositivo (entre esc. 006 y 007) — rompe el show-don't-tell.",
    "El salto temporal 1935/actualidad necesita una anclaje visual más claro en el montaje.",
    "Varios personajes secundarios (compañero de oficina, jefe) no regresan ni tienen función estructural."
  ],
  pacing_notes: "Ritmo lento en el primer bloque de vida cotidiana (esc. 007–021). El espectador necesita ver antes la amenaza para que las escenas domésticas carguen de tensión.",
  overall_score: 7,
  summary: "Thriller de conspiración sobrenatural con una premisa sólida y atmósfera de género negro español. El mundo de la Orden está bien construido y la ambientación histórica añade densidad. El mayor obstáculo es estructural: el catalizador llega tarde y la exposición frena el momentum en el acto inicial."
};

const SCREENPLAY_P2 = {
  nomenclature: {
    sluglines_quality: "Las cabeceras de escena son consistentes en formato numerado (001. INT. LUGAR. DÍA). Algunos números duplicados (dos escenas 011) requieren corrección. El formato es spec-compatible.",
    parentheticals_quality: "Los paréntesis se usan correctamente y con moderación. Algún exceso en escenas de comedia (RODRI reaccionando).",
    transitions_used: ["CORTE A:", "FADE IN:", "FADE OUT."],
    camera_directions_noted: "No hay indicaciones de cámara explícitas — correcto para un guion de spec.",
    dialogue_extensions_found: [],
    format_score: 7,
    issues: [
      "Dos escenas numeradas como 011 — requiere renumeración",
      "Bloque expositivo entre esc. 006 y 007 rompiendo el formato (narración en lugar de acción visual)",
      "Algunas acotaciones demasiado largas (más de 5 líneas) en las escenas de presentación del piso"
    ],
    recommendations: [
      "Renumerar escenas a partir de la segunda 011",
      "Convertir el bloque expositivo de la Orden en diálogo o imagen visual",
      "Reducir las acotaciones descriptivas a 3-4 líneas máximo"
    ]
  },
  color_palettes: [
    {
      scene_type: "Ceremonia subterránea — Museo del Prado 1935",
      mood: "Oscuridad sagrada, terror antiguo",
      colors: [
        { name: "Negro carbón", hex: "#1A1A1A", usage: "Fondo, sombras dominantes" },
        { name: "Dorado envejecido", hex: "#C8972B", usage: "Antorchas, relieves egipcios" },
        { name: "Piedra caliza", hex: "#C2B280", usage: "Muros tallados, suelos" },
        { name: "Carmesí sangre", hex: "#8B1A1A", usage: "Túnicas de la Orden" },
        { name: "Marfil antiguo", hex: "#F5F0E8", usage: "Piel, sudarios" }
      ],
      rationale: "Paleta de culto secreto medieval. El dorado contra el negro crea la dualidad sagrado/oscuro que define a la Orden."
    },
    {
      scene_type: "Piso heredado — Madrid contemporáneo",
      mood: "Bienestar burgués con inquietud latente",
      colors: [
        { name: "Blanco roto", hex: "#F7F5F0", usage: "Paredes, ropa de cama" },
        { name: "Roble envejecido", hex: "#8B6914", usage: "Mobiliario de la abuela" },
        { name: "Gris pizarra", hex: "#5C6370", usage: "Elementos modernos del protagonista" },
        { name: "Verde salvia", hex: "#7D9B76", usage: "Plantas, detalles decorativos" },
        { name: "Negro mate", hex: "#2D2D2D", usage: "Electrodomésticos, tecnología" }
      ],
      rationale: "El choque entre el mobiliario cálido heredado y los objetos fríos modernos refleja la tensión entre el pasado de la abuela y el presente del protagonista."
    },
    {
      scene_type: "Oficina de redacción — día",
      mood: "Rutina gris, alienación profesional",
      colors: [
        { name: "Gris corporativo", hex: "#9E9E9E", usage: "Paredes, particiones" },
        { name: "Blanco fluorescente", hex: "#F0F0F0", usage: "Pantallas, techos" },
        { name: "Azul acero", hex: "#4A6FA5", usage: "Logos, elementos de marca" },
        { name: "Beige desgastado", hex: "#D4C5A9", usage: "Moqueta, mobiliario" },
        { name: "Negro pantalla", hex: "#1E1E1E", usage: "Monitores, ropa del protagonista" }
      ],
      rationale: "Paleta desaturada que comunica el mundo gris del que el protagonista quiere escapar, contrastando con la riqueza visual del mundo de la Orden."
    }
  ]
};

const SCREENPLAY_P3 = {
  dramatic_arc: {
    act_breakdown: "Acto I (esc. 001–021): Presentación del mundo ordinario con la ceremonia histórica como prólogo. El protagonista vive su vida rutinaria mientras hereda el piso. Acto II-A (esc. 022–040): La mudanza y el descubrimiento del cuaderno. La nota de advertencia activa el catalizador. Acto II-B (esc. 041–065): Investigación y escalada de amenazas. La Orden presiona. Acto III (esc. 066–085): Confrontación y resolución.",
    turning_points: [
      "Esc. 001–006: Prólogo en 1935 — establece la Orden y el ritual de resurrección como amenaza ancestral",
      "Esc. 027: Descubrimiento del cuaderno alquímico del abuelo — catalizador principal",
      "Nota de advertencia 'ESTÁS EN PELIGRO' — confirma que el peligro es real, no paranoia",
      "Primer contacto con la Orden en el edificio — el portero revela su verdadera naturaleza"
    ],
    momentum_notes: "El guion gana momentum en el prólogo (esc. 001–006) y lo pierde en el bloque doméstico (esc. 007–026). La recuperación en esc. 027 es sólida pero tardía."
  },
  tension_map: {
    curve_description: "Curva de M invertida: pico en el prólogo, caída en la vida cotidiana, recuperación gradual desde el catalizador hasta el clímax.",
    peak_moments: [
      "Esc. 006: Resurrección del cadáver en la ceremonia subterránea",
      "Esc. 027–028: Descubrimiento del cuaderno y su contenido en código",
      "Nota anónima de advertencia en la puerta"
    ],
    tension_valleys: [
      "Esc. 007–021: Rutina laboral y doméstica — necesaria para el personaje pero demasiado extensa",
      "Esc. 022–023: Cena con la novia — bien escrita pero no aporta tensión narrativa"
    ],
    pacing_issues: [
      "Bloque cotidiano esc. 007–021 demasiado largo sin micro-tensión que mantenga al espectador enganchado",
      "La exposición de la Orden (texto narrado entre esc. 006–007) detiene el ritmo visualmente"
    ]
  },
  thematic_analysis: {
    central_themes: ["Herencia y secretos familiares", "Conspiración histórica vs. vida moderna", "Lo sobrenatural irrumpiendo en lo cotidiano"],
    theme_development: "El tema de la herencia opera en dos niveles: el piso físico y el legado oculto del abuelo como miembro de la Orden. El cuaderno alquímico es el objeto que conecta ambos.",
    symbolic_elements: [
      "El cuadro roto que revela el cuaderno — la fachada familiar que oculta la verdad",
      "El portero siempre presente — la vigilancia constante de la Orden",
      "Las antorchas medievales en Madrid moderno — la persistencia de lo antiguo en lo contemporáneo"
    ]
  },
  opening_assessment: {
    hook_quality: 8,
    hook_analysis: "El prólogo en 1935 con la ceremonia de resurrección en el Museo del Prado es un gancho potente y cinematográfico. Establece el tono, el mundo y la amenaza en 6 escenas eficientes.",
    what_works: "La atmósfera de culto secreto está bien conseguida. La elección del Museo del Prado como escenario es original y visualmente rica. El personaje del Hombre Mayor funciona como introducción a la Orden.",
    what_to_fix: "El corte brusco de 1935 a la actualidad (esc. 007) necesita un puente visual más claro. Un objeto, sonido o plano que conecte ambas épocas reforzaría la coherencia narrativa."
  },
  improvement_opportunities: [
    "Adelantar el catalizador: el descubrimiento del cuaderno debe ocurrir en esc. 015 como máximo, no en 027",
    "Eliminar el bloque expositivo de la Orden y convertirlo en escenas dramáticas — mostrar, no contar",
    "Añadir micro-tensión en el bloque doméstico: señales sutiles de la Orden observando antes del catalizador",
    "Desarrollar la motivación del antagonista principal de la Orden — por qué quieren el cuaderno ahora",
    "Resolver la numeración duplicada de escenas (dos esc. 011)"
  ],
  rewrite_action_plan: [
    { section: "Escenas 007–021", action: "Intercalar señales de vigilancia de la Orden (sombras, objetos movidos) para mantener tensión", priority: "high" },
    { section: "Entre esc. 006 y 007", action: "Eliminar el bloque de texto expositivo. Distribuir la información de la Orden en diálogos naturales a lo largo del Acto II", priority: "high" },
    { section: "Escena 027", action: "Adelantar a esc. 013–015. El cuaderno debe aparecer antes para que el bloque doméstico cargue de tensión retrospectiva", priority: "high" },
    { section: "Numeración", action: "Renumerar desde la segunda esc. 011 y revisar toda la numeración hasta el final", priority: "medium" },
    { section: "Antagonista principal", action: "Añadir una escena donde el antagonista de la Orden revela su objetivo específico respecto al cuaderno", priority: "medium" }
  ]
};

// ── Novel Analysis ─────────────────────────────────────────────────────────────

const NOVEL_CHUNK = {
  characters: [
    { name: "Protagonista", role: "Héroe reluctante que navega entre el mundo conocido y el desconocido. En esta sección establece sus contradicciones internas." },
    { name: "Antagonista", role: "Fuerza opuesta cuya motivación ideológica se revela gradualmente. Cree genuinamente en su causa." }
  ],
  events: [
    { estimatedPage: 12, event: "El protagonista recibe la llamada que cambia su mundo. La negativa inicial revela su miedo al compromiso.", tension: 55 },
    { estimatedPage: 28, event: "Primer encuentro con la fuerza antagonista. El protagonista subestima la amenaza, error que pagará caro.", tension: 72 },
    { estimatedPage: 45, event: "Traición de un personaje de confianza. El protagonista pierde su red de seguridad.", tension: 85 }
  ],
  strengths: [
    "Voz narrativa consistente y distintiva con marcas de estilo reconocibles",
    "Construcción de atmósfera densa a través de detalles sensoriales específicos"
  ],
  weaknesses: [
    "El ritmo se ralentiza en los pasajes de introspección del protagonista en el Acto II",
    "Algunos personajes secundarios no tienen arco propio"
  ],
  avgTension: 65,
  proseObservations: "La prosa combina frases cortas en momentos de acción con párrafos largos e interiorizados en la reflexión. El uso del tiempo presente crea urgencia. La voz es literaria sin sacrificar accesibilidad.",
  themeHints: [
    "La identidad heredada vs. la identidad elegida como tensión central",
    "El precio de la lealtad cuando los valores colisionan",
    "La memoria como herramienta de poder y vulnerabilidad"
  ],
  pivotalScenes: [
    { title: "La llamada que no puede ignorar", description: "El momento en que el protagonista recibe información que destruye su statu quo. La escena funciona como incidente incitante definitivo. Su rechazo inicial revela el arco que deberá completar.", purpose: "Incidente incitante — lanza el protagonista al mundo de la historia", tension: 68 },
    { title: "La traición del aliado", description: "El personaje en quien el protagonista más confiaba revela su verdadera lealtad. La escena está construida con habilidad: las señales estaban presentes desde el principio. El impacto emocional es el mayor del libro hasta este punto.", purpose: "Todo está perdido — fuerza al protagonista a actuar solo", tension: 88 }
  ]
};

const NOVEL_SYNTH_P1 = {
  overall_score: 74,
  summary: "Una novela de construcción sólida con una voz narrativa genuina y una premisa que sostiene el interés durante los tres actos. El mayor acierto es la complejidad moral de todos sus personajes — nadie es puramente villano o héroe. La debilidad principal está en el ritmo del Acto II, que pierde tensión en los pasajes de introspección. Con ajustes estructurales, el manuscrito tiene potencial editorial claro.",
  dramatic_arc: {
    current_state: "Estructura de tres actos reconocible. El Acto I establece bien el mundo y lanza al protagonista con un catalizador sólido. El Acto II tiene un midpoint efectivo pero pierde energía entre las páginas 120-160 con exceso de introspección. El Acto III recupera el ritmo y el clímax emocional está bien construido.",
    strengths: [
      "Catalizador potente y bien plantado desde las primeras páginas",
      "El midpoint genera una inversión genuina que redefine la historia",
      "El clímax emocional está preparado con suficientes flashbacks y señales",
      "El personaje del antagonista tiene una lógica interna coherente que lo humaniza"
    ],
    weaknesses: [
      "El Acto II-B (pp. 120–160) pierde tensión con cuatro capítulos consecutivos de introspección",
      "La resolución de la subtrama romántica se siente apresurada respecto al espacio que ocupa el resto",
      "Algunos capítulos de transición podrían comprimirse sin pérdida narrativa",
      "El incidente 'Todo está perdido' necesita consecuencias más concretas antes del clímax"
    ],
    recommended_improvements: [
      "Intercalar acción externa en los capítulos introspectivos del Acto II-B",
      "Añadir 2-3 páginas a la resolución de la subtrama romántica",
      "Comprimir los capítulos de transición en el Acto II-A",
      "Hacer que el momento 'Todo está perdido' cueste algo tangible e irreversible al protagonista"
    ]
  },
  character_balance: {
    balance_score: 71,
    protagonists: [
      { name: "Protagonista", role: "Héroe con defecto central que debe superar", arc: "Parte de la parálisis y el miedo al compromiso. En el midpoint acepta el coste real de su decisión. Al final elige actuar a pesar de la certeza de pérdida — la transformación es creíble y ganada." }
    ],
    antagonists: [
      { name: "Antagonista", motivation: "Cree que el orden existente es injusto y que el fin justifica los medios. Su traición personal en el pasado lo endureció ideológicamente. Su motivación es genuinamente comprensible aunque sus métodos sean indefendibles." }
    ],
    supporting: [
      { name: "Aliado principal", function: "Ancla emocional del protagonista. Su traición en el Acto II es el golpe narrativo más efectivo del libro." },
      { name: "Mentor", function: "Introduce las reglas del mundo y sale demasiado pronto. Su ausencia en el Acto III deja un vacío estructural." },
      { name: "Figura romántica", function: "Aporta estabilidad y humanidad. Merece más agencia propia — actualmente funciona más como espejo del protagonista que como personaje independiente." }
    ],
    recommendations: [
      "Dar una escena de agencia independiente a la figura romántica en el Acto II",
      "El mentor debería dejar un objeto o tarea que continúe su función narrativa tras su salida",
      "Añadir una escena donde el antagonista tiene razón — la ambigüedad moral fortalece el conflicto",
      "El aliado traicionero necesita una escena de reestablecimiento antes de la traición para que el golpe sea mayor"
    ]
  },
  tension_map: {
    tension_curve: [
      { page: 1, tension: 30 }, { page: 20, tension: 58 }, { page: 40, tension: 72 },
      { page: 60, tension: 65 }, { page: 80, tension: 78 }, { page: 100, tension: 55 },
      { page: 120, tension: 48 }, { page: 140, tension: 52 }, { page: 160, tension: 70 },
      { page: 180, tension: 88 }, { page: 200, tension: 95 }, { page: 220, tension: 62 },
      { page: 240, tension: 45 }
    ],
    peaks: [40, 180, 200],
    valleys: [100, 120],
    pacing_issues: [
      "Páginas 100–140: cuatro capítulos de introspección consecutivos reducen la tensión dramática a su mínimo",
      "Página 220 en adelante: la resolución avanza demasiado rápido — el lector necesita más tiempo para asimilar el clímax",
      "Capítulos de transición en páginas 60–75: bien escritos pero podrían comprimirse en dos tercios"
    ]
  },
  key_improvement_opportunities: [
    "Intercalar acción o amenaza externa en el bloque introspectivo pp. 100–140",
    "Extender la resolución en 10-15 páginas para dar cierre a las subtramas secundarias",
    "Fortalecer el momento 'Todo está perdido' con una pérdida irreversible y concreta",
    "Dar más agencia a la figura romántica en el Acto II",
    "Revisar el ritmo de los capítulos de transición para comprimir sin perder matices"
  ]
};

// ── Poem Analysis ──────────────────────────────────────────────────────────────

const POEM_S24 = {
  executive_summary: "Una colección que mezcla la tradición lírica española y la imaginería lovecraftiana en una síntesis poco convencional. Lorca aporta el duende y el símbolo carnal; Lovecraft introduce la cosmología del horror cósmico. El resultado es una voz propia que usa ambas tradiciones como material de construcción antes que como modelos a imitar. La calidad técnica es alta y la coherencia temática sostenida.",
  main_strengths: ["Síntesis original de dos tradiciones aparentemente incompatibles", "Dominio del verso libre con pulso rítmico consistente", "Imágenes que integran lo visceral y lo cósmico con naturalidad"],
  global_score: 78,
  poetry_type: "Lírica experimental con raíces surrealistas y elementos de horror cósmico",
  dominant_tone: "Melancólico-sublime",
  central_themes: ["La muerte como umbral y no como final", "Lo cósmico irrumpiendo en lo cotidiano", "El cuerpo como mapa de lo inefable", "El duende como fuerza más antigua que el lenguaje"],
  axes: {
    linguistic_density: { score: 82, label: "Alta compresión semántica", explanation: "Cada verso carga con capas de significado. La economía verbal es notable: pocas palabras, mucho peso. Hay momentos donde la densidad bordea la opacidad, pero en su mayoría beneficia a la atmósfera." },
    musicality: { score: 75, label: "Verso libre con assonancia trabajada", explanation: "La métrica es libre pero no arbitraria. Hay una musicalidad interna construida con aliteraciones y asonancias controladas. La influencia lorquiana se nota en el ritmo del endecasílabo adaptado." },
    sensory_imagery: { score: 88, label: "Imaginería sensorial vívida", explanation: "Los poemas construyen mundos sensoriales completos. La mezcla de imágenes orgánicas (sangre, tierra, flores) con las cósmicas (abismos sin fondo, geometría no euclidiana) es el mayor acierto de la colección." },
    lyrical_emotion: { score: 71, label: "Emoción contenida y destilada", explanation: "La emoción está presente pero filtrada a través de la distancia cósmica. No hay sentimentalismo. La frialdad lovecraftiana templa el ardor lorquiano, con resultados interesantes." },
    narrative: { score: 45, label: "Mínima narrativa lineal", explanation: "Los poemas no cuentan historias en sentido convencional. Son evocaciones, fragmentos de una mitología mayor. La coherencia es temática y simbólica, no narrativa." },
    characters: { score: 52, label: "Yo lírico plural y esquivo", explanation: "Hay un yo poético pero es inestable, cósmico. A veces es humano, a veces parece una entidad que observa desde fuera del tiempo. Esta ambigüedad es productiva." },
    structure: { score: 68, label: "Forma libre con instinto compositivo", explanation: "La mayoría de los poemas tienen una estructura interna coherente aunque no se ajusten a formas fijas. El poeta sabe cuándo un poema debe terminar." }
  }
};

const POEM_S58 = {
  meter_analysis: "Predomina el verso libre con longitudes variables (7-14 sílabas). Se detectan ecos del endecasílabo y el heptasílabo en momentos clave, herencia lorquiana consciente. Los poemas más cortos adoptan una cadencia más regular.",
  rhythm_patterns: "El ritmo se construye mediante la repetición anafórica y la gradación. Las series de tres elementos son recurrentes, creando una cadencia tripartita con resonancias bíblicas y rituales.",
  rhyme_scheme: "Sin rima consonante sistemática. La asonancia aparece en finales de estrofa como recurso de cohesión sonora antes que estructural.",
  sound_resources: ["Aliteración con sibilantes para crear atmósfera de inquietud ('susurra', 'sombra', 'sangre')", "Asonancia en -a/-o para dar gravedad a los finales de poema", "Onomatopeya en los poemas de horror cósmico que evoca lo inhumano"],
  metaphor_quality: "Las metáforas son originales y arriesgadas. La combinación de lo orgánico con lo cósmico produce imágenes que no se han visto antes en la poesía en castellano: 'los dioses son hongos que crecen en el reverso de las estrellas'. La calidad es alta aunque ocasionalmente la rareza supera la resonancia.",
  symbolic_elements: [
    { symbol: "La puerta", meaning: "Umbral entre el mundo conocido y la cosmología lovecraftiana. Aparece en seis poemas distintos." },
    { symbol: "La sangre verde", meaning: "Símbolo híbrido: la vitalidad lorquiana mezclada con la biología alienígena de Lovecraft. Lo humano contaminado de lo cósmico." },
    { symbol: "El duende oscuro", meaning: "El duende lorquiano reinterpretado como entidad cósmica antigua. No es inspiración sino posesión." }
  ],
  synesthesia_examples: ["'El sonido del negro' — color como experiencia auditiva", "'Dios huele a geometría rota' — lo abstracto como olfato"],
  originality_of_images: "Alta. La colección construye un vocabulario visual propio que no es derivado de ninguna de las dos tradiciones que cita. Hay una voz genuina detrás de la síntesis.",
  dominant_emotions: [
    { emotion: "Sublimidad", percentage: 35 },
    { emotion: "Angustia cósmica", percentage: 28 },
    { emotion: "Melancolía", percentage: 20 },
    { emotion: "Asombro", percentage: 17 }
  ],
  meaning_layers: ["Capa superficial: naturaleza, muerte, cuerpo", "Capa simbólica: los dioses como metáfora del inconsciente", "Capa filosófica: la insignificancia humana ante la vastedad cósmica"],
  reader_effect: "El lector termina la colección con una sensación de haber visitado un mundo coherente y perturbador. La suma es mayor que las partes individuales.",
  authenticity_score: 8,
  risk_taking: "Alto. La síntesis Lorca-Lovecraft podría haber sido kitsch y no lo es. El poeta toma riesgos formales y temáticos que pagan.",
  voice_singularity: "Muy alta. Esta voz no se confunde con ninguna otra en la poesía española contemporánea."
};

const POEM_S913 = {
  strengths: [
    { point: "Coherencia de mundo", example: "Los 30+ poemas construyen una mitología consistente donde los símbolos se repiten y evolucionan" },
    { point: "Calidad de imagen", example: "'Los dioses son hongos que crecen en el reverso de las estrellas' — imagen que no se olvida" },
    { point: "Equilibrio entre tradiciones", example: "Ninguna de las dos influencias aplasta a la otra. La síntesis es genuina." }
  ],
  weaknesses: [
    { point: "Algunos poemas son demasiado herméticos", example: "Los poemas centrales de la serie cósmica bordean la ininteligibilidad sin ganar en resonancia" },
    { point: "Longitud desigual", example: "Los poemas más cortos tienen mayor impacto que los extensos, que pierden tensión" }
  ],
  suggestions: [
    { title: "Ordenación temática", description: "Agrupar los poemas en tres secciones: Lorca, Lovecraft, Síntesis. La progresión sería más clara.", example: "Sección I: 'El duende'; Sección II: 'Lo que duerme'; Sección III: 'El umbral'" },
    { title: "Podar los poemas extensos", description: "Los poemas de más de 30 versos podrían reducirse a sus estrofas más potentes." }
  ],
  similar_poets: [
    { name: "Federico García Lorca", similarity: "Influencia directa y declarada. La imaginería duendesca y el ritmo", movement: "Generación del 27" },
    { name: "H.P. Lovecraft (adaptado)", similarity: "La cosmología y el horror cósmico como material poético", movement: "Horror cósmico" },
    { name: "Pablo García Casado", similarity: "Poesía española contemporánea con tensión entre cotidiano y trascendente", movement: "Poesía española contemporánea" }
  ],
  literary_movement: "Poesía española contemporánea con raíces surrealistas y elementos de lo fantástico y el horror cósmico",
  artistic_value: "La colección tiene valor artístico genuino. No es un experimento fallido sino una obra con voz propia que merece lectores.",
  recommendation: "polish" as const,
  recommendation_justification: "El material es sólido pero hay poemas que necesitan revisión. Con una edición cuidadosa y una ordenación reflexiva, la colección podría tener recorrido editorial.",
  glossary: [
    { term: "Duende", definition: "Concepto lorquiano: fuerza oscura que inspira el arte auténtico, vinculada a la muerte y la irracionalidad" },
    { term: "Horror cósmico", definition: "Género literario desarrollado por H.P. Lovecraft: la insignificancia del ser humano ante entidades y verdades que superan su comprensión" }
  ],
  emotion_map: [],
  style_evolution: [],
  recommended_order: []
};

// ── Proofread ──────────────────────────────────────────────────────────────────

const PROOFREAD_DNA = {
  language: "Español",
  register: "Literario con influencias del ensayo filosófico. Registro culto y reflexivo.",
  sentence_rhythm: "Frases largas y sinuosas con subordinadas encadenadas. Ritmo pausado que imita la cadencia del pensamiento. Alternancia controlada con frases cortas para impacto.",
  punctuation_style: "Uso frecuente del punto y coma para enlazar ideas. Guiones largos para paréntesis explicativos. Dos puntos como anuncio de desarrollo conceptual.",
  pov_and_tense: "Primera persona del plural ('nosotros') que incluye al lector. Presente del indicativo para tesis; pretérito imperfecto para ejemplos históricos.",
  idiosyncrasies: [
    "Uso intencionado del punto y coma donde la gramática normativa preferiría punto seguido — es una elección rítmica deliberada",
    "Frases que comienzan con 'Y' o 'Pero' como recurso retórico de énfasis",
    "Mayúsculas en conceptos filosóficos abstractos (el Ser, la Verdad, lo Otro) — marca de estilo filosófico"
  ],
  dialogue_style: "Sin diálogos directos. Citas académicas entre comillas españolas «».",
  paragraph_structure: "Párrafos medianos a largos (8-15 líneas). Cada párrafo desarrolla una sola idea central con ejemplos y contraejemplos."
};

// Editorial brief (Pass 0) — the proofreader now opens with this, so the mock
// must return the full brief shape (genre + style DNA + techniques/targets).
const PROOFREAD_BRIEF = {
  genre: "cuento literario de tono realista",
  style: PROOFREAD_DNA,
  genre_techniques: [
    "detalle sensorial concreto que ancla la emoción en lo físico",
    "economía de medios: dejar que el subtexto haga el trabajo",
    "cadencia pausada que imita el paso del tiempo interior",
  ],
  elevation_targets: [
    "sustituir verbos planos por verbos precisos y cargados",
    "convertir la emoción contada en reacción física mostrada",
    "apretar frases fofas sin perder el ritmo del autor",
    "profundizar la atmósfera de soledad y desarraigo",
  ],
  preserve: [
    "la voz reflexiva en primera persona",
    "los acontecimientos y el orden del relato",
    "las imágenes clave (el río, las monedas, el pueblo vacío)",
  ],
  avoid: [
    "sentimentalismo explícito",
    "moralejas cerradas",
    "adjetivación redundante",
  ],
  weight_read: "La intensidad debe crecer hacia el reencuentro fallido; la prosa carga el peso en la soledad final del protagonista.",
};

/**
 * Pass-1 correction is now PLAIN PROSE (no JSON): the model returns the whole
 * passage rewritten. The mock echoes the passage back in full — preserving every
 * word so the pipeline can prove it reassembles the COMPLETE manuscript — while
 * applying a handful of safe, real orthographic fixes so the red diff is non-empty.
 */
function makeProofreadChunk(originalText: string): string {
  const fixes: [RegExp, string][] = [
    [/\bhabia\b/g, 'había'], [/\bvivia\b/g, 'vivía'], [/\bcaminava\b/g, 'caminaba'],
    [/\brio\b/g, 'río'], [/\bfria\b/g, 'fría'], [/\bdia\b/g, 'día'], [/\basi\b/g, 'así'],
    [/\bguardo\b/g, 'guardó'], [/\bsiguio\b/g, 'siguió'], [/\bencontro\b/g, 'encontró'],
    [/\bsabia\b/g, 'sabía'], [/\bhabian\b/g, 'había'], [/\bmas cercano\b/g, 'más cercano'],
    [/\bDe acuerdo a\b/g, 'De acuerdo con'], [/\bEn base a\b/g, 'Con base en'],
    [/\bpregunto\b/g, 'preguntó'], [/\bmiro\b/g, 'miró'], [/\bllego\b/g, 'llegó'],
    [/\bsintio\b/g, 'sintió'], [/\bveia\b/g, 'veía'],
  ];
  let out = originalText;
  for (const [re, to] of fixes) out = out.replace(re, to);
  return out;
}

// ── Screenplay Completion ──────────────────────────────────────────────────────

const COMPLETION_P1 = {
  title: "Oscuro Dorado",
  current_act: "Acto II — Primera mitad",
  current_position: "El protagonista ha cruzado el umbral y está en medio del mundo especial. El catalizador está establecido y los aliados presentados, pero el midpoint aún no ha ocurrido.",
  what_works: [
    "La premisa visual es sólida y cinematográfica — el contraste entre el dorado de la era dorada y la oscuridad del declive funciona como metáfora visual constante",
    "Los personajes principales tienen voces diferenciadas y arcos claros",
    "La atmósfera de época está bien construida con detalles específicos y auténticos"
  ],
  what_needs_work: [
    "El midpoint no ha llegado — la historia necesita una inversión que cambie los términos del conflicto",
    "La subtrama romántica está presente pero sin desarrollo suficiente para pagar en el Acto III",
    "El antagonista necesita más presencia en las páginas escritas"
  ],
  missing_structure: {
    beats_missing: ["Midpoint (inversión o falsa victoria)", "El coste — los malos estrechan el cerco", "Todo está perdido", "Noche oscura del alma", "Ruptura hacia el Acto III", "Finale — plan, confrontación, ejecución", "Imagen final"],
    summary: "Faltan aproximadamente 55-65 páginas para completar el guion. El Acto II-B y el Acto III están por escribir. El trabajo inmediato es construir el midpoint y la escalada hasta el clímax."
  },
  characters_to_develop: [
    { name: "Antagonista", current_state: "Mencionado pero con presencia escénica limitada", suggested_dev: "Necesita al menos 2-3 escenas propias en el Acto II-B donde muestre su poder e inteligencia antes del clímax" },
    { name: "Interés romántico", current_state: "Personaje de apoyo sin agencia propia", suggested_dev: "Una escena donde tome una decisión que afecte al protagonista independientemente de la trama principal" }
  ],
  nomenclature_notes: [
    "Mantener la consistencia en las cabeceras: INT./EXT. LUGAR - MOMENTO",
    "Revisar los paréntesis en el diálogo — algunos son innecesarios y el director los ignorará"
  ],
  extra_ideas: [
    "Una escena en el Acto II-B donde el protagonista tiene que elegir entre su objetivo y proteger a alguien cercano añadiría dilema moral al clímax",
    "Considerar un flashback breve que explique el origen del conflicto central — daría peso histórico a la confrontación final"
  ]
};

const COMPLETION_P2 = {
  scene_plan: [
    { number: 1, slugline: "INT. OFICINA DEL ANTAGONISTA - DÍA", purpose: "Establecer al antagonista como fuerza real e inteligente", key_action: "El antagonista descubre el plan del protagonista y moviliza sus recursos", dialogue_note: "Frase que revela que lleva más tiempo al tanto de todo de lo que el protagonista cree", page_estimate: 3 },
    { number: 2, slugline: "EXT. CALLE - NOCHE", purpose: "Midpoint: falsa victoria del protagonista", key_action: "El protagonista cree haber conseguido lo que quería — pero el precio real no es visible aún", dialogue_note: "Silencio significativo del aliado que presagia la complicación", page_estimate: 4 },
    { number: 3, slugline: "INT. PISO DEL PROTAGONISTA - MADRUGADA", purpose: "Primer crack en la estrategia", key_action: "El protagonista descubre que ha sido usado — la información que obtuvo era falsa o parcial", dialogue_note: "'Lo que encontraste es lo que querían que encontraras'", page_estimate: 3 },
    { number: 4, slugline: "EXT. LUGAR EMBLEMÁTICO - DÍA", purpose: "Confrontación con el aliado sobre la traición parcial", key_action: "El aliado revela parte de la verdad — pero no toda. La confianza se fractura.", dialogue_note: "El aliado tiene sus propias razones válidas aunque el daño es real", page_estimate: 4 },
    { number: 5, slugline: "INT. ARCHIVO / BIBLIOTECA - DÍA", purpose: "Investigación — el protagonista busca la verdad por su cuenta", key_action: "Descubrimiento de la pieza que faltaba: el verdadero alcance del plan del antagonista", dialogue_note: "Monólogo interior o llamada de teléfono donde procesa lo que acaba de ver", page_estimate: 3 },
    { number: 6, slugline: "INT./EXT. PERSECUCIÓN - NOCHE", purpose: "Los malos estrechan el cerco — el antagonista actúa", key_action: "Ataque o intimidación directa al protagonista o a alguien cercano a él", dialogue_note: "Sin diálogo — secuencia de acción pura", page_estimate: 5 },
    { number: 7, slugline: "INT. LUGAR SEGURO - NOCHE", purpose: "Todo está perdido — el coste se hace real", key_action: "El protagonista pierde algo o a alguien irreemplazable. No hay vuelta atrás.", dialogue_note: "Escena sin música. El protagonista solo con las consecuencias.", page_estimate: 4 },
    { number: 8, slugline: "EXT. AMANECER - ALBA", purpose: "Noche oscura del alma — decisión final", key_action: "El protagonista decide qué tipo de persona quiere ser y cuál es su precio", dialogue_note: "Puede ser una llamada, una carta, o simplemente una mirada a la ciudad que amanecer", page_estimate: 2 },
    { number: 9, slugline: "INT. TERRENO DEL ANTAGONISTA - DÍA", purpose: "Ruptura hacia el Acto III — plan de ataque", key_action: "El protagonista y los aliados que le quedan diseñan el contraataque final", dialogue_note: "'Esta vez sabemos lo que nos va a costar. Lo hacemos igual.'", page_estimate: 3 },
    { number: 10, slugline: "EXT./INT. CONFRONTACIÓN FINAL - DÍA/NOCHE", purpose: "Finale — la batalla que decide todo", key_action: "Enfrentamiento directo entre protagonista y antagonista. El plan funciona a medias — hay improvisation.", dialogue_note: "El antagonista tiene razón en algo — el protagonista lo reconoce antes de la decisión final", page_estimate: 8 },
    { number: 11, slugline: "INT. LUGAR DEL COMIENZO - DÍA SIGUIENTE", purpose: "Imagen final — el mundo ha cambiado", key_action: "El protagonista en el mismo lugar del inicio. Algo ha cambiado en cómo lo ve o en cómo está.", dialogue_note: "Sin diálogo o con una sola línea que resuene con el comienzo", page_estimate: 2 }
  ],
  color_palettes: [
    {
      scene_type: "Confrontación final — clímax",
      mood: "Tensión máxima, destino decidido",
      colors: [
        { name: "Dorado oscuro", hex: "#B8860B", usage: "Luz ambiental dominante — la era dorada corrompida" },
        { name: "Negro profundo", hex: "#0D0D0D", usage: "Sombras, antagonista" },
        { name: "Rojo sangre", hex: "#8B0000", usage: "Acentos de peligro, heridas" },
        { name: "Plata vieja", hex: "#A8A8A8", usage: "Objetos y armas" },
        { name: "Blanco hueso", hex: "#F5F5DC", usage: "Piel, ropa protagonista" }
      ],
      rationale: "La paleta del clímax invierte los valores del comienzo: el dorado ya no es esperanza sino el color del mundo que hay que destruir para que algo nuevo pueda nacer."
    },
    {
      scene_type: "Noche oscura del alma",
      mood: "Soledad, decisión irrevocable",
      colors: [
        { name: "Azul medianoche", hex: "#1a237e", usage: "Cielo, ambiente" },
        { name: "Gris ceniza", hex: "#757575", usage: "Entorno urbano" },
        { name: "Naranja distante", hex: "#E65100", usage: "Única luz cálida en el encuadre" },
        { name: "Negro mate", hex: "#212121", usage: "Silueta del protagonista" },
        { name: "Blanco luna", hex: "#F3F4F6", usage: "Luna, reflejos en el agua" }
      ],
      rationale: "El protagonista como silueta oscura contra el azul frío, con una sola luz cálida lejana que representa lo que podría perder o lo que quiere proteger."
    }
  ]
};

const COMPLETION_P3 = {
  dramatic_arc: {
    existing_arc: "El guion en sus páginas actuales cubre un Acto I completo y el primer cuarto del Acto II. El catalizador está establecido con claridad, el protagonista ha entrado en el mundo especial y los aliados están en su lugar. La promesa de la premisa se ha cumplido: el mundo del guion es coherente y tiene reglas claras.",
    turning_points: [
      "Imagen inicial — el mundo ordinario del protagonista y lo que tiene que perder",
      "Catalizador — el evento que fuerza al protagonista a actuar",
      "Cruce del umbral — el protagonista abandona la seguridad y entra en el mundo especial",
      "Conocimiento de los aliados — la configuración del equipo"
    ],
    momentum_notes: "El momentum es sólido en el Acto I. El Acto II-A comienza bien pero necesita que el midpoint llegue pronto para no perder energía. Las páginas escritas muestran un pulso narrativo firme."
  },
  tension_map: {
    curve_description: "Tensión ascendente con el catalizador correcto. El guion escrito llega hasta el 35-40% del arco total. Hay que mantener la curva ascendente sin picos prematuros.",
    peak_moments: ["El catalizador — momento de mayor tensión en las páginas escritas", "La primera resistencia del antagonista"],
    tension_valleys: ["El periodo de aclimatación al mundo especial — necesario pero puede comprimirse ligeramente"],
    pacing_issues: ["El Acto II-A necesita el midpoint pronto — cada escena adicional sin inversión drena energía"]
  },
  thematic_analysis: {
    central_themes: ["El precio de la ambición", "La lealtad cuando todo colapsa", "El dorado como metáfora del pasado idealizado"],
    theme_development: "El tema del 'oscuro dorado' está bien sembrado en las páginas actuales. El contraste visual entre la brillantez superficial y la corrupción interna es consistente.",
    suggested_themes: ["Incorporar la pregunta de si el antagonista tiene razón en algo — añadiría profundidad moral", "El legado como carga y como responsabilidad"]
  },
  opening_assessment: {
    hook_quality: 7,
    hook_analysis: "La apertura establece el tono y el mundo con eficiencia. La imagen inicial es evocadora y la promesa de la premisa es clara.",
    what_works: "La atmósfera de la imagen inicial es inmediata y no requiere explicación. El protagonista se establece con economía.",
    what_to_fix: "Considerar si la primera escena podría comenzar en el momento más tarde posible — arrancar más cerca del catalizador si el Acto I-A actual es demasiado largo."
  },
  improvement_opportunities: [
    "Escribir el midpoint como siguiente prioridad — es el corazón del Acto II",
    "Dar presencia al antagonista en las próximas escenas antes del clímax",
    "Sembrar en el Acto II-B la pieza que pagará en el clímax (objeto, información, relación)",
    "Asegurar que 'Todo está perdido' tenga consecuencias irreversibles y tangibles"
  ],
  completion_priorities: [
    { section: "Próximas 5-10 páginas", action: "Escribir el midpoint: falsa victoria o revelación que invierte los términos del conflicto", priority: "high" as const },
    { section: "Escenas del antagonista", action: "Añadir 2-3 escenas donde el antagonista actúa por su cuenta, aumentando la presión sobre el protagonista", priority: "high" as const },
    { section: "Subtrama romántica", action: "Desarrollar en 1-2 escenas antes del clímax para que el pago emocional sea mayor", priority: "medium" as const },
    { section: "Todo está perdido", action: "Asegurarse de que el protagonista pierde algo genuinamente irreemplazable — no solo un contratiempo", priority: "high" as const },
    { section: "Imagen final", action: "Preparar desde ahora la imagen o el detalle que cerrará el guion espejando la apertura", priority: "low" as const }
  ]
};

// ── Adaptation: Novel → Screenplay ────────────────────────────────────────────

const ADAPT_ANALYSIS = {
  title: "Bienvenidas sean las Bestias",
  detected_format: "novel",
  language: "Español",
  genre: "Drama literario",
  total_scenes: 58,
  total_chapters: 0,
  protagonist: "La narradora",
  synopsis: "Una novela de voz en primera persona que explora la ruptura de una mujer con las expectativas sociales y familiares que la han definido. La narradora, en la treintena, decide deliberadamente desmantelar la vida 'correcta' que ha construido para descubrir qué queda cuando se elimina todo lo que se ha hecho por los demás.\n\nA lo largo de la novela, los vínculos con su madre, su ex pareja y su círculo social se someten a una tensión que revela las dinámicas de poder que los sostenían. El clímax no es un evento externo sino interno: el momento en que la narradora elige lo incómodo sobre lo familiar.",
  tone_notes: "Voz íntima e inteligente, a veces irónica. Ritmo pausado con destellos de urgencia. La frialdad de la narradora hacia sí misma es deliberada y debe preservarse.",
  world_notes: "Madrid contemporáneo. Ambiente urbano burgués-intelectual. Los interiores dicen mucho sobre los personajes.",
  key_characters: [
    { name: "La narradora", role: "protagonist", description: "Mujer en la treintena, inteligente y autoconsciente. Su mayor defecto es usar la inteligencia como escudo. Su arco consiste en aprender a sentir sin analizarlo." },
    { name: "La madre", role: "antagonist", description: "Antagonista amorosa. No quiere hacer daño — simplemente no puede concebir que su hija quiera otra cosa. Su amor es real y su control también." },
    { name: "El ex", role: "supporting", description: "Representa el camino no tomado y el camino tomado al mismo tiempo. Su presencia cuestiona si la narradora huye hacia adelante o hacia atrás." }
  ],
  act_breakdown: [
    { act: "Acto I", summary: "La narradora en el equilibrio precario de su vida 'correcta'. Un evento desencadenante —la boda de una amiga, una conversación con la madre— revela la grieta.", key_beats: ["La vida perfecta como máscara", "El detonante: algo pequeño que lo rompe todo", "La decisión: voy a dejar de fingir"] },
    { act: "Acto II-A", summary: "Los primeros pasos del desmantelamiento. Los vínculos se tensan. Los que la rodean reaccionan con confusión y después con presión.", key_beats: ["Las primeras fisuras en las relaciones", "El ex reaparece", "La madre escala la presión"] },
    { act: "Acto II-B", summary: "El coste real se hace visible. La narradora duda. Todo está perdido cuando elige un paso que no puede deshacer.", key_beats: ["La duda — ¿merece la pena?", "El paso irrevocable", "El momento más solo"] },
    { act: "Acto III", summary: "La resolución no es triunfo sino claridad. La narradora no gana lo que esperaba — gana algo que no sabía que necesitaba.", key_beats: ["La confrontación con la madre", "La despedida del ex", "La nueva imagen inicial"] }
  ]
};

// ── Detection engine ───────────────────────────────────────────────────────────

function detectPromptType(prompt: string): string {
  const p = prompt.toLowerCase();

  // ── Adaptation (must come before novel checks to avoid excerpt clash) ────────
  if (p.includes('literary adapter') && p.includes('act_breakdown')) return 'adapt-analysis';
  if (p.includes('professional screenwriter') && (p.includes('screenplay adaptation') || p.includes('acto') || p.includes('act i') || p.includes('act ii') || p.includes('act iii'))) return 'adapt-act';
  if (p.includes('literary novelist') && (p.includes('novel adaptation') || p.includes('acto') || p.includes('act i') || p.includes('act ii'))) return 'adapt-novel-act';

  // ── Novel synthesis (must come before novel-chunk — synth prompts contain "section summaries") ──
  if (p.includes('section summaries') && (p.includes('dramatic_arc') || p.includes('character_balance'))) return 'novel-synth-p1';
  if (p.includes('section summaries') && p.includes('voice_and_style')) return 'novel-synth-p2';

  // ── Novel chunk — identified by "literary analyst" + "excerpt" or "chunk N of" ──
  if (p.includes('literary analyst') && (p.includes('chunk') || p.includes('excerpt'))) return 'novel-chunk';
  if (p.includes('secciones')) return 'novel-chunk';

  // ── Screenplay ───────────────────────────────────────────────────────────────
  if (p.includes('screenplay analyst') && p.includes('act_structure')) return 'screenplay-p1';
  if (p.includes('nomenclature') && p.includes('color_palettes')) return 'screenplay-p2';
  if (p.includes('dramaturg') && p.includes('dramatic_arc')) return 'screenplay-p3';

  // ── Completion ───────────────────────────────────────────────────────────────
  if (p.includes('completion consultant') || p.includes('incomplete screenplay')) return 'completion-p1';
  if (p.includes('scene_plan') && p.includes('color_palettes')) return 'completion-p2';
  if (p.includes('dramaturg') && p.includes('existing_arc')) return 'completion-p3';

  // ── Poems ────────────────────────────────────────────────────────────────────
  if (p.includes('poetry critic') && p.includes('global_score')) return 'poem-s24';
  if (p.includes('sections 5-8') || (p.includes('meter_analysis') && p.includes('metaphor'))) return 'poem-s58';
  if (p.includes('sections 9') || (p.includes('strengths') && p.includes('similar_poets'))) return 'poem-s913';

  // ── Proofread ────────────────────────────────────────────────────────────────
  // Chunk (Pass 1) FIRST: its prompt embeds the brief block (which contains the
  // words "EDITORIAL BRIEF"), so it must be matched before the brief classifier.
  if (p.includes('corrected-and-elevated passage') || (p.includes('line editor') && p.includes('passage:'))) return 'proofread-chunk';
  if (p.includes('corrected_text') && p.includes('corrections')) return 'proofread-chunk';
  // Brief (Pass 0): keyed on the JSON schema token 'genre_techniques' (underscore),
  // which appears only in the brief prompt, never in the chunk's "Genre techniques".
  if (p.includes('genre_techniques') || p.includes('build the editorial brief')) return 'proofread-brief';
  if (p.includes('style dna') || p.includes('idiosyncrasies')) return 'proofread-dna';

  return 'generic';
}

const ADAPT_ACT_I = `BIENVENIDAS SEAN LAS BESTIAS

Escrito por
Basado en la novela de Alejo Malia


IMAGEN INICIAL

INT. APARTAMENTO DE ELENA — MAÑANA

Un apartamento ordenado hasta el dolor. Todo en su lugar exacto. ELENA (34) está de pie frente al espejo del baño, vestida para trabajar. Se mira durante un momento demasiado largo.

ELENA (V.O.)
Hay una versión de mí que sabe exactamente qué hacer. Se levanta a las siete. Desayuna bien. Llega puntual.

Se aplica el pintalabios. Una línea perfecta.

ELENA (V.O.) (CONT'D)
Esa versión gana.

EXT. CALLE — MAÑANA

Elena camina entre la gente. Eficiente. Invisible.

INT. OFICINA — DÍA

El espacio abierto de una empresa de comunicación. Elena en su mesa, rodeada de gente más joven que habla más alto.

COMPAÑERA
Elena, ¿vienes esta noche a la despedida de Sofía?

ELENA
(sin levantar la vista)
No puedo.

COMPAÑERA
¿Otra vez?

ELENA
Tengo cosas.

La compañera se encoge de hombros y se va. Elena mira la pantalla. En el fondo de su ojo, algo.

INT. BODA DE CLAUDIA — NOCHE

Una boda perfecta. Flores blancas. Champán. Elena de pie junto a la barra, copa en mano, observando.

CLAUDIA
(radiante, abrazándola)
¡Elena! ¿Qué te parece todo?

ELENA
Es precioso.

CLAUDIA
¿Y tú? ¿Cuándo es la tuya?

Pausa mínima. Elena sonríe.

ELENA
No lo sé.

CLAUDIA
Pero con Marcos, ¿no? Lleváis cuatro años.

ELENA
Tres.

CLAUDIA
Lo mismo. Ya es el momento, ¿no?

La música sube. Claudia se va con su nuevo marido. Elena mira el champán. Lo deja en la barra sin terminar.

EXT. TERRAZA DE LA BODA — NOCHE

Elena sola. Las luces de Madrid abajo. Saca el teléfono. Hay tres llamadas perdidas de MARCOS y una de su MADRE.

Marca a su madre.

ELENA
(cuando contesta)
Hola, mamá.

MADRE (V.O.)
¿Cómo está la boda? ¿Es tan bonita como esperabas?

ELENA
Sí.

MADRE (V.O.)
¿Y Marcos? ¿Lo está pasando bien?

ELENA
No vino.

MADRE (V.O.)
¿No vino? ¿Por qué?

ELENA
Tenía trabajo.

MADRE (V.O.)
Hija...

ELENA
Mamá, estoy bien.

MADRE (V.O.)
¿Seguro?

Elena mira las luces.

ELENA
Seguro.

Cuelga. Mira el teléfono. Borra la llamada de Marcos sin escucharla.`;

const ADAPT_ACT_2A = `INT. APARTAMENTO DE ELENA — MAÑANA (SIGUIENTE DÍA)

Elena en la cama. Marcos no está. La almohada de su lado, perfectamente colocada.

Se levanta. Va a la cocina. Abre la nevera. La cierra sin coger nada.

Coge el teléfono. Escribe a Marcos: "¿Puedo llamarte?" Lo borra. Lo vuelve a escribir. Lo envía.

Tres minutos. Sin respuesta.

INT. DESPACHO DE LA TERAPEUTA — DÍA

Una sala pequeña y neutra. Elena en el sofá, espalda recta.

TERAPEUTA
¿Qué pasó en la boda?

ELENA
Nada. Fue una boda.

TERAPEUTA
¿Y?

ELENA
Y nada. Me pareció todo muy... correcto.

TERAPEUTA
¿Correcto?

ELENA
Correcto. Las flores eran correctas. La música era correcta. La novia era correcta.

Pausa.

ELENA (CONT'D)
¿Puede ser que lo correcto sea lo peor?

INT. RESTAURANTE — NOCHE

Elena y MARCOS (37). Frente a frente. La cena a medio comer.

MARCOS
¿Qué quieres que te diga?

ELENA
No quiero que me digas nada. Quiero saber qué sientes.

MARCOS
Siento que estás rara desde la boda de Claudia.

ELENA
¿Rara.

MARCOS
Distante.

Elena mira el plato.

ELENA
¿Cuándo fue la última vez que me preguntaste cómo estaba?

MARCOS
Te pregunto todos los días.

ELENA
Preguntas si he comido. Si he dormido. Si tengo frío.

MARCOS
¿Y eso está mal?

ELENA
No está mal. Está bien. Todo está muy bien.

Silencio.

MARCOS
Elena...

ELENA
Quiero separarme.

Marcos la mira. Deja el tenedor.

MARCOS
¿Qué?

ELENA
Creo que tenemos que separarnos.

MARCOS
¿Por una boda a la que fui porque tenía una presentación al día siguiente?

ELENA
No es por la boda.

INT. APARTAMENTO DE ELENA — NOCHE (MÁS TARDE)

Elena sola. El apartamento igual de ordenado. Igual de silencioso. Se sienta en el suelo, apoyada en el sofá. Mira el techo.

ELENA (V.O.)
Pensé que me sentiría peor.`;

const ADAPT_ACT_2B = `INT. CASA DE LA MADRE — DÍA

La cocina de siempre. La MADRE (63) prepara café. Elena en la silla de siempre.

MADRE
¿Y qué vas a hacer ahora?

ELENA
No lo sé.

MADRE
¿Cómo que no lo sabes? Tienes treinta y cuatro años, Elena.

ELENA
Ya lo sé.

MADRE
¿Vas a quedarte sola?

ELENA
Estoy sola desde hace tiempo.

La madre pone el café en la mesa. Se sienta enfrente.

MADRE
Eso no es verdad. Tienes a Marcos.

ELENA
Ya no.

MADRE
Tenías a Marcos. Y lo has...

ELENA
¿Lo he qué?

MADRE
Lo has tirado.

Elena mira el café.

ELENA
¿Sabes cuándo fue la última vez que hice algo porque quería hacerlo, no porque era lo que tocaba?

MADRE
La vida es hacer lo que toca.

ELENA
¿Para quién?

INT. APARTAMENTO DE ELENA — NOCHE

Elena en el suelo del salón rodeada de cajas. Está vaciando los cajones. Saca cosas, las mira, decide.

Fotos de Marcos: a la caja.
Un jersey que no es suyo: a la caja.
Una invitación a una boda a la que no quería ir: a la basura.
Un libro que nunca ha abierto porque "debería" leerlo: a la basura.

Se detiene. Coge un objeto pequeño —algo personal, íntimo. Lo sostiene.

ELENA (V.O.)
Dicen que las personas cambian. No creo que sea verdad. Creo que se cansan de fingir que no son lo que son.

Lo pone en la caja de "quedarse".

EXT. PARQUE — AMANECER

Elena sola. El parque vacío. Sienta en un banco. No hace nada.

Un perro se acerca, la olfatea, se va.

Elena mira cómo sale el sol.

ELENA (V.O.)
Hay un momento antes de que empiece el día en el que Madrid pertenece a nadie. Me gusta ese momento.`;

const ADAPT_ACT_III = `INT. DESPACHO DE LA TERAPEUTA — DÍA

Elena. Distinta. No en el exterior — algo interno ha cambiado.

TERAPEUTA
¿Cómo estás?

ELENA
Asustada.

TERAPEUTA
¿De qué?

ELENA
De que esto sea la versión real. Y de que la versión real sea peor.

TERAPEUTA
¿Peor que qué?

ELENA
Que la versión que tenía antes.

Pausa.

TERAPEUTA
¿Y si no es peor? ¿Si simplemente es más honesta?

INT. CASA DE LA MADRE — DÍA

La misma cocina. Pero algo ha cambiado en cómo Elena ocupa el espacio.

MADRE
He estado pensando.

ELENA
¿En qué?

MADRE
En que quizás no te escuché suficiente.

Elena la mira. Primera vez que su madre dice algo así.

MADRE (CONT'D)
No sé si lo que estás haciendo está bien. Pero...

ELENA
¿Pero?

MADRE
Pero eres mi hija. Y te quiero aunque no lo entienda.

Elena asiente. No llora. Pero algo se afloja.

EXT. CALLE — TARDE

Elena camina. Mismo barrio. Misma ropa, más o menos. Pero diferente.

Su teléfono suena. Es MARCOS.

Lo mira. Lo deja sonar. Luego, cuando para, lo llama.

ELENA
Hola.

MARCOS (V.O.)
Hola.

Silencio.

ELENA
¿Cómo estás?

MARCOS (V.O.)
Bien. ¿Y tú?

ELENA
Bien.

Otro silencio. Pero este es diferente.

ELENA (CONT'D)
Creo que te debo una explicación mejor.

MARCOS (V.O.)
No tienes que...

ELENA
Sí tengo.

INT. BAR — TARDE

Elena y Marcos. Esta vez sin la tensión de antes. Dos personas que se conocen bien hablando por primera vez con honestidad.

ELENA
No era contigo. Quiero que lo sepas.

MARCOS
Lo sé.

ELENA
No sé si eso es mejor o peor.

MARCOS
(después de un momento)
Es honesto.

Levantan los vasos. No es un brindis por lo que fue. Es otra cosa.

EXT. CALLE — TARDE

Elena sola. Camina sin destino particular. El sol de Madrid. La gente. El ruido.

ELENA (V.O.)
Hay una versión de mí que sabe exactamente qué hacer. Se levanta a las siete. Desayuna bien. Llega puntual.

Se detiene frente a un escaparate. Se ve reflejada.

ELENA (V.O.) (CONT'D)
Esa versión gana. Pero ya no sé si quiero ganar de esa manera.

La imagen de Elena en el escaparate. Madrid detrás. El sol.

FADE OUT.

FIN`;

// ── Main export ────────────────────────────────────────────────────────────────

export async function getMockResponse(prompt: string): Promise<string> {
  const type = detectPromptType(prompt);
  await new Promise(r => setTimeout(r, 200 + Math.random() * 400)); // simulate latency

  switch (type) {
    case 'novel-chunk':       return JSON.stringify(NOVEL_CHUNK);
    case 'novel-synth-p1':    return JSON.stringify(NOVEL_SYNTH_P1);
    case 'novel-synth-p2':    return JSON.stringify({ voice_and_style: { narrative_perspective: "Primera persona del presente, acceso total a la interioridad", prose_quality: "Prosa densa y metafórica con momentos de precisión casi quirúrgica", dialogue_quality: "Diálogo natural que carga con el subtexto sin explicitarlo", strengths: ["Voz narrativa inconfundible", "Ritmo que sabe cuándo acelerar y cuándo detenerse"], weaknesses: ["Algunos diálogos secundarios son demasiado expositivos"], recommended_improvements: ["Revisar los diálogos del Acto II-B para eliminar la exposición directa"] }, theme_analysis: { central_theme: "La herencia como carga y como revelación: lo que recibimos no elegido define lo que debemos superar para ser nosotros mismos.", secondary_themes: ["La memoria como herramienta de poder y vulnerabilidad", "La lealtad cuando los valores fundamentales colisionan", "El precio real de la libertad"], symbolic_elements: [{ symbol: "El objeto heredado", meaning: "Lo que el pasado impone al presente — la historia que no pedimos pero que nos define" }, { symbol: "El espejo", meaning: "La identidad construida en oposición a los demás — nos vemos a través de cómo nos miran" }], thematic_coherence: "El tema central es consistente en los tres actos. La metáfora de la herencia opera simultáneamente en el plano literal y el simbólico." }, scene_breakdown: { pivotal_scenes: [{ act: "Acto I", page_range: "1–25", title: "La herencia que nadie pidió", description: "El protagonista recibe lo que le corresponde según las reglas del mundo: bienes, expectativas, secretos. La escena establece que la herencia no es solo material.", narrative_purpose: "Catalizador y presentación del tema central en un solo movimiento narrativo", tension: 58 }, { act: "Acto II", page_range: "110–125", title: "La traición que tenía sentido", description: "El personaje de confianza revela su lealtad verdadera. Retrospectivamente, las señales estaban todas. La escena construye un dolor doble: la traición y el haberse engañado.", narrative_purpose: "Todo está perdido — el protagonista pierde su red de seguridad y debe actuar desde la vulnerabilidad real", tension: 91 }] }, opening_assessment: { hook_strength: 71, hook_verdict: "La apertura establece la voz y el mundo con eficiencia. El lector sabe dónde está desde la primera página.", first_chapter_pacing: "Ritmo deliberadamente pausado que refleja el estado interior del protagonista.", reader_contract: "Esta es una historia de transformación interior. No habrá acción externa espectacular, pero habrá verdad emocional." }, comparative_analysis: { comp_titles: [{ title: "El nombre del viento", author: "Patrick Rothfuss", similarity: "Narrador con voz fuerte e identificable que cuenta su propia historia con distancia reflexiva" }, { title: "Patria", author: "Fernando Aramburu", similarity: "Narrativa de consecuencias de largo alcance y personajes moralmente complejos en un mundo reconocible" }], market_positioning: "Ficción literaria para lectores adultos que buscan profundidad emocional e intelectual", target_audience: "Lectores de 25-50 años con preferencia por la ficción literaria en castellano", genre_conventions_followed: ["Arco de transformación del protagonista", "Resolución que cierra el tema central"], genre_conventions_subverted: ["Sin antagonista claramente malvado", "La victoria no es externa sino interna"] }, rewrite_action_plan: { immediate_priorities: [{ action: "Comprimir el bloque introspectivo del Acto II-B intercalando tensión externa", expected_impact: "Recuperar el ritmo perdido y mantener al lector enganchado" }], structural_rewrites: ["Adelantar en 15 páginas el momento 'Todo está perdido'", "Extender la resolución en 10-15 páginas para dar cierre a subtramas"], line_edit_focus_areas: ["Reducir la frecuencia de adverbios en el Acto II"], scenes_to_strengthen: ["La traición del aliado — añadir una escena de reestablecimiento previo", "El clímax emocional — asegurar que el protagonista hace una elección activa, no pasiva"] } });
    case 'screenplay-p1':     return JSON.stringify(SCREENPLAY_P1);
    case 'screenplay-p2':     return JSON.stringify(SCREENPLAY_P2);
    case 'screenplay-p3':     return JSON.stringify(SCREENPLAY_P3);
    case 'completion-p1':     return JSON.stringify(COMPLETION_P1);
    case 'completion-p2':     return JSON.stringify(COMPLETION_P2);
    case 'completion-p3':     return JSON.stringify(COMPLETION_P3);
    case 'poem-s24':          return JSON.stringify(POEM_S24);
    case 'poem-s58':          return JSON.stringify(POEM_S58);
    case 'poem-s913':         return JSON.stringify(POEM_S913);
    case 'proofread-brief':   return JSON.stringify(PROOFREAD_BRIEF);
    case 'proofread-dna':     return JSON.stringify(PROOFREAD_DNA);
    case 'proofread-chunk': {
      // The passage is the last """…""" block in the prompt (PASSAGE section).
      const segs = prompt.split('"""');
      const passage = segs.length >= 2 ? segs[segs.length - 2] : prompt;
      return makeProofreadChunk(passage.trim());
    }
    case 'adapt-analysis':    return JSON.stringify(ADAPT_ANALYSIS);
    case 'adapt-act': {
      if (prompt.includes('Act I') || prompt.includes('Acto I')) return ADAPT_ACT_I;
      if (prompt.includes('Act II-A') || prompt.includes('Acto II-A')) return ADAPT_ACT_2A;
      if (prompt.includes('Act II-B') || prompt.includes('Acto II-B')) return ADAPT_ACT_2B;
      return ADAPT_ACT_III;
    }
    default:
      // No hand-authored fixture for this tool — synthesize a response of the
      // RIGHT SHAPE from the schema the prompt itself asks for, so newer tools
      // (documentary, production-plan, collage, sequel, tv-series, podcast,
      // world-encyclopedia, film-dossier, book-launch…) still produce populated
      // output through the real pipeline. Prose prompts get believable prose.
      return synthFromSchema(prompt);
  }
}

// ── Schema-shaped synthesis for tools without a hand-authored fixture ──────────

function firstBalanced(s: string, open: '{' | '['): string | null {
  const close = open === '{' ? '}' : ']';
  const start = s.indexOf(open);
  if (start < 0) return null;
  let depth = 0, str: string | null = null;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (str) { if (c === str && s[i - 1] !== '\\') str = null; continue; }
    if (c === '"' || c === "'") { str = c; continue; }
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return s.slice(start, i + 1); }
  }
  return null;
}

function extractSchema(prompt: string): string | null {
  const cue = /(?:return\s+only\s+valid\s+json|only\s+valid\s+json|return\s+json)\s*:?/gi;
  let idx = -1, m: RegExpExecArray | null;
  while ((m = cue.exec(prompt))) idx = m.index + m[0].length;
  const tail = idx >= 0 ? prompt.slice(idx) : prompt;
  return firstBalanced(tail, '{') ?? firstBalanced(tail, '[');
}

let mockCounter = 0;
function fillSchema(node: unknown): unknown {
  if (typeof node === 'string') {
    const s = node.split('|')[0].trim().replace(/^\d+[-–]\d+\s*/, '');
    return s.length > 1 ? s : `Audit sample ${++mockCounter}`;
  }
  if (typeof node === 'number') return node || 7;
  if (typeof node === 'boolean') return node;
  if (Array.isArray(node)) {
    const tmpl = node.length ? node[0] : 'Audit item';
    return [fillSchema(tmpl), fillSchema(tmpl), fillSchema(tmpl)];
  }
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(node as object)) out[k] = fillSchema((node as Record<string, unknown>)[k]);
    return out;
  }
  return node;
}

/** Public for the audit harness: build a mock response purely from the prompt. */
export function synthFromSchema(prompt: string): string {
  const wantsJSON = /json/i.test(prompt) && /[{[]/.test(prompt);
  if (!wantsJSON) {
    const passage = prompt.match(/"""([\s\S]*?)"""/)?.[1]?.trim();
    let out = passage && passage.length > 40 ? passage
      : 'The audit harness returns deterministic placeholder prose so the whole document pipeline runs with no model call.';
    while (out.length < Math.max(1200, (passage?.length ?? 0) * 1.1)) out += '\n\n' + out.slice(0, 400);
    return out;
  }
  const schema = extractSchema(prompt);
  if (!schema) return JSON.stringify({ audit_mock: true });
  const cleaned = schema
    .replace(/([\s,{}[\]])\/\/[^\n]*/g, '$1')   // strip // comments (not URLs)
    .replace(/,(\s*[}\]])/g, '$1');             // strip trailing commas
  let template: unknown;
  try { template = JSON.parse(cleaned); } catch { return JSON.stringify({ audit_mock: true }); }
  return JSON.stringify(fillSchema(template));
}
