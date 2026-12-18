/**
 * author-styles.ts — Author Narrative Style Database
 *
 * TypeScript port of the Python AuthorNarrativeStyle / AUTHOR_STRUCTURES system.
 * 62 authors, deduplicated, covering all major literary traditions.
 *
 * pacing[5] maps 1:1 to NCA phases:
 *   [0] Act1  [1] Act2_Rising  [2] Act2_Mid  [3] Climax  [4] Resolution
 *
 * All numeric fields are 0.0–1.0.
 */

export interface AuthorNarrativeStyle {
  author:            string;
  nationality:       string;
  style:             string;
  typicalStructure:  string;
  /** Narrative intensity per NCA phase: [Act1, Act2_Rising, Act2_Mid, Climax, Resolution] */
  pacing:            [number, number, number, number, number];
  characterFocus:    number;
  thematicDepth:     number;
  plotComplexity:    number;
  emotionalImpact:   number;
  commonTechniques:  string[];
  endingStyle:       string;
  bestForGenre:      string[];
  description:       string;
}

// ── The full database ─────────────────────────────────────────────────────────

export const AUTHOR_STYLES: Record<string, AuthorNarrativeStyle> = {
  'Gabriel García Márquez': {
    author: 'Gabriel García Márquez', nationality: 'Colombia',
    style: 'Realismo Mágico', typicalStructure: 'Circular y multi-generacional',
    pacing: [0.45, 0.70, 0.85, 0.90, 0.75],
    characterFocus: 0.92, thematicDepth: 0.95, plotComplexity: 0.85, emotionalImpact: 0.90,
    commonTechniques: ['Realismo mágico', 'Hipérboles', 'Tiempo circular', 'Sagas familiares'],
    endingStyle: 'Mítico', bestForGenre: ['magical_realism', 'literary_fiction'],
    description: 'Tiempo circular y fusión de lo real y lo fantástico.',
  },
  'Jorge Luis Borges': {
    author: 'Jorge Luis Borges', nationality: 'Argentina',
    style: 'Ficción Intelectual', typicalStructure: 'Laberíntica y metaficcional',
    pacing: [0.60, 0.75, 0.80, 0.85, 0.70],
    characterFocus: 0.65, thematicDepth: 1.00, plotComplexity: 0.98, emotionalImpact: 0.75,
    commonTechniques: ['Laberintos', 'Espejos', 'Metaficción', 'Universos paralelos'],
    endingStyle: 'Paradójico', bestForGenre: ['philosophical_fiction', 'literary_fiction'],
    description: 'Estructuras mentales infinitas y filosóficas.',
  },
  'Julio Cortázar': {
    author: 'Julio Cortázar', nationality: 'Argentina',
    style: 'Experimental', typicalStructure: 'No lineal y lúdica',
    pacing: [0.50, 0.80, 0.85, 0.90, 0.65],
    characterFocus: 0.85, thematicDepth: 0.88, plotComplexity: 0.90, emotionalImpact: 0.82,
    commonTechniques: ['Estructura fragmentada', 'Saltos temporales', 'Juego narrativo', 'Fantástico cotidiano'],
    endingStyle: 'Abierto', bestForGenre: ['experimental', 'literary_fiction'],
    description: 'Narrativa juguetona y fragmentada.',
  },
  'Fyodor Dostoevsky': {
    author: 'Fyodor Dostoevsky', nationality: 'Russia',
    style: 'Psicológico Profundo', typicalStructure: 'Intensa y moral',
    pacing: [0.55, 0.85, 0.95, 1.00, 0.70],
    characterFocus: 0.98, thematicDepth: 0.97, plotComplexity: 0.85, emotionalImpact: 0.95,
    commonTechniques: ['Monólogos internos', 'Dilemas morales', 'Redención', 'Culpa y castigo'],
    endingStyle: 'Redentor o trágico', bestForGenre: ['psychological', 'literary_fiction'],
    description: 'Exploración extrema del alma humana.',
  },
  'Franz Kafka': {
    author: 'Franz Kafka', nationality: 'Czechia',
    style: 'Absurdo Existencial', typicalStructure: 'Pesadilla burocrática',
    pacing: [0.65, 0.80, 0.85, 0.90, 0.55],
    characterFocus: 0.90, thematicDepth: 0.96, plotComplexity: 0.80, emotionalImpact: 0.88,
    commonTechniques: ['Transformación', 'Alienación', 'Burocracia opresiva', 'Lógica onírica'],
    endingStyle: 'Absurdo', bestForGenre: ['absurdist', 'literary_fiction'],
    description: 'Atmósfera de alienación y opresión.',
  },
  'Marcel Proust': {
    author: 'Marcel Proust', nationality: 'France',
    style: 'Memoria y Tiempo', typicalStructure: 'Reflexiva y digresiva',
    pacing: [0.30, 0.60, 0.75, 0.85, 0.80],
    characterFocus: 0.95, thematicDepth: 0.98, plotComplexity: 0.75, emotionalImpact: 0.92,
    commonTechniques: ['Flujo de conciencia', 'Memoria involuntaria', 'Largo aliento', 'Digresiones'],
    endingStyle: 'Reflexivo', bestForGenre: ['literary_fiction'],
    description: 'Profunda exploración del tiempo y la memoria.',
  },
  'Ernest Hemingway': {
    author: 'Ernest Hemingway', nationality: 'USA',
    style: 'Iceberg Theory', typicalStructure: 'Minimalista',
    pacing: [0.60, 0.75, 0.80, 0.85, 0.65],
    characterFocus: 0.88, thematicDepth: 0.82, plotComplexity: 0.60, emotionalImpact: 0.85,
    commonTechniques: ['Prosa seca', 'Subtext', 'Diálogos cortos', 'Lo no dicho'],
    endingStyle: 'Trágico y contenido', bestForGenre: ['literary_fiction', 'war'],
    description: 'La fuerza está en lo no dicho.',
  },
  'William Faulkner': {
    author: 'William Faulkner', nationality: 'USA',
    style: 'Southern Gothic', typicalStructure: 'No lineal y polifónica',
    pacing: [0.50, 0.80, 0.90, 0.95, 0.70],
    characterFocus: 0.93, thematicDepth: 0.94, plotComplexity: 0.92, emotionalImpact: 0.90,
    commonTechniques: ['Múltiples narradores', 'Tiempo fragmentado', 'Monólogo interior', 'Decadencia sureña'],
    endingStyle: 'Trágico', bestForGenre: ['southern_gothic', 'literary_fiction'],
    description: 'Decadencia y complejidad sureña.',
  },
  'Jane Austen': {
    author: 'Jane Austen', nationality: 'UK',
    style: 'Social Satire', typicalStructure: 'Clásica y equilibrada',
    pacing: [0.55, 0.70, 0.80, 0.85, 0.75],
    characterFocus: 0.95, thematicDepth: 0.85, plotComplexity: 0.70, emotionalImpact: 0.88,
    commonTechniques: ['Ironía social', 'Free indirect discourse', 'Matrimonio y clase', 'Agudeza verbal'],
    endingStyle: 'Armonioso', bestForGenre: ['romance', 'satire'],
    description: 'Crítica elegante de la sociedad.',
  },
  'Leo Tolstoy': {
    author: 'Leo Tolstoy', nationality: 'Russia',
    style: 'Realismo Épico', typicalStructure: 'Épica histórica',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.97, thematicDepth: 0.96, plotComplexity: 0.88, emotionalImpact: 0.93,
    commonTechniques: ['Gran elenco', 'Fresco histórico', 'Dimensión moral', 'Descripción total'],
    endingStyle: 'Moral', bestForGenre: ['historical_fiction', 'literary_fiction'],
    description: 'Novelas monumentales con profundidad moral.',
  },
  'Haruki Murakami': {
    author: 'Haruki Murakami', nationality: 'Japan',
    style: 'Surreal Contemporáneo', typicalStructure: 'Onírica y paralela',
    pacing: [0.55, 0.80, 0.85, 0.90, 0.70],
    characterFocus: 0.90, thematicDepth: 0.88, plotComplexity: 0.85, emotionalImpact: 0.85,
    commonTechniques: ['Mundos paralelos', 'Melancolía urbana', 'Pop culture', 'Soledad moderna'],
    endingStyle: 'Abierto', bestForGenre: ['magical_realism', 'literary_fiction'],
    description: 'Atmósfera onírica y melancólica.',
  },
  'Stephen King': {
    author: 'Stephen King', nationality: 'USA',
    style: 'Horror Moderno', typicalStructure: 'Lenta construcción + explosión',
    pacing: [0.40, 0.75, 0.90, 1.00, 0.65],
    characterFocus: 0.88, thematicDepth: 0.75, plotComplexity: 0.80, emotionalImpact: 0.92,
    commonTechniques: ['Construcción lenta', 'Terror cotidiano', 'Personajes profundos', 'Trauma psicológico'],
    endingStyle: 'Catártico', bestForGenre: ['horror', 'thriller'],
    description: 'Maestro de la tensión gradual.',
  },
  'J.K. Rowling': {
    author: 'J.K. Rowling', nationality: 'UK',
    style: 'Épica Juvenil', typicalStructure: 'Clásica heroica',
    pacing: [0.50, 0.70, 0.85, 0.95, 0.80],
    characterFocus: 0.93, thematicDepth: 0.80, plotComplexity: 0.85, emotionalImpact: 0.90,
    commonTechniques: ['Misterios entrelazados', 'Mundo secundario detallado', 'Amistad', 'Viaje del héroe'],
    endingStyle: 'Triunfante', bestForGenre: ['fantasy', 'young_adult'],
    description: 'Estructura heroica bien construida.',
  },
  'George Orwell': {
    author: 'George Orwell', nationality: 'UK',
    style: 'Distopía Política', typicalStructure: 'Descenso progresivo',
    pacing: [0.60, 0.80, 0.90, 0.95, 0.55],
    characterFocus: 0.85, thematicDepth: 0.98, plotComplexity: 0.75, emotionalImpact: 0.88,
    commonTechniques: ['Sátira política', 'Prosa clara', 'Totalitarismo', 'Alienación del individuo'],
    endingStyle: 'Pesimista', bestForGenre: ['dystopian', 'political_fiction'],
    description: 'Advertencia social a través de la distopía.',
  },
  'Virginia Woolf': {
    author: 'Virginia Woolf', nationality: 'UK',
    style: 'Modernismo', typicalStructure: 'Flujo de conciencia',
    pacing: [0.35, 0.65, 0.80, 0.85, 0.75],
    characterFocus: 0.96, thematicDepth: 0.97, plotComplexity: 0.70, emotionalImpact: 0.90,
    commonTechniques: ['Stream of consciousness', 'Impresionismo temporal', 'Interior femenino', 'Poesía en prosa'],
    endingStyle: 'Reflexivo', bestForGenre: ['literary_fiction', 'modernism'],
    description: 'Exploración interna profunda.',
  },
  'Margaret Atwood': {
    author: 'Margaret Atwood', nationality: 'Canada',
    style: 'Distopía Feminista', typicalStructure: 'Descenso controlado',
    pacing: [0.55, 0.80, 0.90, 0.95, 0.65],
    characterFocus: 0.90, thematicDepth: 0.96, plotComplexity: 0.80, emotionalImpact: 0.89,
    commonTechniques: ['Ironía distópica', 'Voz femenina', 'Poder y género', 'Futuro especulativo'],
    endingStyle: 'Amargo', bestForGenre: ['dystopian', 'feminist_fiction'],
    description: 'Crítica social afilada.',
  },
  'Vladimir Nabokov': {
    author: 'Vladimir Nabokov', nationality: 'Russia/USA',
    style: 'Estilista', typicalStructure: 'Elegante y compleja',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.70],
    characterFocus: 0.88, thematicDepth: 0.94, plotComplexity: 0.92, emotionalImpact: 0.85,
    commonTechniques: ['Prosa exquisita', 'Narradores poco fiables', 'Juego lingüístico', 'Patrones ocultos'],
    endingStyle: 'Irónico', bestForGenre: ['literary_fiction'],
    description: 'Estilo impecable y juego lingüístico.',
  },
  'James Joyce': {
    author: 'James Joyce', nationality: 'Ireland',
    style: 'Modernismo Extremo', typicalStructure: 'Flujo de conciencia total',
    pacing: [0.40, 0.65, 0.80, 0.90, 0.75],
    characterFocus: 0.85, thematicDepth: 0.97, plotComplexity: 0.95, emotionalImpact: 0.88,
    commonTechniques: ['Monólogo interior', 'Epifanías', 'Intertextualidad', 'Lenguaje experimental'],
    endingStyle: 'Abierto', bestForGenre: ['literary_fiction', 'modernism'],
    description: 'Revolucionario del lenguaje.',
  },
  'Isabel Allende': {
    author: 'Isabel Allende', nationality: 'Chile',
    style: 'Realismo Mágico Femenino', typicalStructure: 'Multi-generacional',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.93, thematicDepth: 0.90, plotComplexity: 0.80, emotionalImpact: 0.92,
    commonTechniques: ['Matriarcas fuertes', 'Historia latinoamericana', 'Amor y política', 'Generaciones'],
    endingStyle: 'Esperanzador', bestForGenre: ['magical_realism', 'historical_fiction'],
    description: 'Realismo mágico con enfoque femenino.',
  },
  'Cormac McCarthy': {
    author: 'Cormac McCarthy', nationality: 'USA',
    style: 'Minimalismo Violento', typicalStructure: 'Cruda y bíblica',
    pacing: [0.55, 0.80, 0.90, 0.95, 0.60],
    characterFocus: 0.85, thematicDepth: 0.92, plotComplexity: 0.78, emotionalImpact: 0.90,
    commonTechniques: ['Prosa sin puntuación convencional', 'Violencia bíblica', 'Paisaje como personaje', 'Bien vs mal'],
    endingStyle: 'Pesimista', bestForGenre: ['western', 'post_apocalyptic'],
    description: 'Brutalidad y belleza en la desolación.',
  },
  'Chinua Achebe': {
    author: 'Chinua Achebe', nationality: 'Nigeria',
    style: 'Postcolonial', typicalStructure: 'Realista cultural',
    pacing: [0.55, 0.75, 0.85, 0.90, 0.70],
    characterFocus: 0.90, thematicDepth: 0.93, plotComplexity: 0.80, emotionalImpact: 0.88,
    commonTechniques: ['Oralidad africana', 'Colonialismo', 'Identidad cultural', 'Proverbios Igbo'],
    endingStyle: 'Trágico', bestForGenre: ['postcolonial', 'literary_fiction'],
    description: 'Crítica al colonialismo.',
  },
  'Toni Morrison': {
    author: 'Toni Morrison', nationality: 'USA',
    style: 'Gótico Afroamericano', typicalStructure: 'No lineal y poética',
    pacing: [0.50, 0.80, 0.90, 0.95, 0.75],
    characterFocus: 0.94, thematicDepth: 0.96, plotComplexity: 0.85, emotionalImpact: 0.93,
    commonTechniques: ['Memoria traumática', 'Comunidad negra', 'No-linealidad', 'Poesía en prosa'],
    endingStyle: 'Poderoso', bestForGenre: ['literary_fiction', 'historical_fiction'],
    description: 'Exploración del trauma racial.',
  },
  'Salman Rushdie': {
    author: 'Salman Rushdie', nationality: 'India/UK',
    style: 'Mágico Político', typicalStructure: 'Épica satírica',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.70],
    characterFocus: 0.88, thematicDepth: 0.92, plotComplexity: 0.90, emotionalImpact: 0.85,
    commonTechniques: ['Realismo mágico político', 'Postcolonialismo', 'Historia india', 'Sátira'],
    endingStyle: 'Épico', bestForGenre: ['magical_realism', 'postcolonial'],
    description: 'Fusión de política e imaginación.',
  },
  'Umberto Eco': {
    author: 'Umberto Eco', nationality: 'Italy',
    style: 'Intelectual', typicalStructure: 'Laberíntica y erudita',
    pacing: [0.55, 0.75, 0.85, 0.90, 0.75],
    characterFocus: 0.80, thematicDepth: 0.95, plotComplexity: 0.93, emotionalImpact: 0.80,
    commonTechniques: ['Símbolos', 'Semiología', 'Historia medieval', 'Intertextualidad'],
    endingStyle: 'Intelectual', bestForGenre: ['literary_fiction', 'mystery'],
    description: 'Novelas llenas de referencias culturales.',
  },
  'Agatha Christie': {
    author: 'Agatha Christie', nationality: 'UK',
    style: 'Misterio Clásico', typicalStructure: 'Enigma cerrado',
    pacing: [0.60, 0.80, 0.85, 0.95, 0.80],
    characterFocus: 0.75, thematicDepth: 0.70, plotComplexity: 0.92, emotionalImpact: 0.75,
    commonTechniques: ['Whodunit', 'Pistas falsas', 'Detective brillante', 'Giro final'],
    endingStyle: 'Resolución', bestForGenre: ['mystery', 'thriller'],
    description: 'Maestra del whodunit.',
  },
  'Neil Gaiman': {
    author: 'Neil Gaiman', nationality: 'UK',
    style: 'Fantasía Oscura', typicalStructure: 'Mítica moderna',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.90, thematicDepth: 0.88, plotComplexity: 0.85, emotionalImpact: 0.90,
    commonTechniques: ['Mitología', 'Mundos mágicos', 'Metáforas oscuras', 'Maravilla y horror'],
    endingStyle: 'Poético', bestForGenre: ['fantasy', 'dark_fantasy'],
    description: 'Fantasía oscura y mitológica.',
  },
  'Octavia E. Butler': {
    author: 'Octavia E. Butler', nationality: 'USA',
    style: 'Sci-Fi Social', typicalStructure: 'Distopía progresiva',
    pacing: [0.55, 0.80, 0.90, 0.95, 0.70],
    characterFocus: 0.92, thematicDepth: 0.95, plotComplexity: 0.85, emotionalImpact: 0.90,
    commonTechniques: ['Raza y género', 'Poder y supervivencia', 'Biología extraña', 'Resistencia'],
    endingStyle: 'Duro', bestForGenre: ['sci_fi', 'dystopian'],
    description: 'Ciencia ficción con fuerte crítica social.',
  },
  'Ray Bradbury': {
    author: 'Ray Bradbury', nationality: 'USA',
    style: 'Fantasía Poética', typicalStructure: 'Lírica y moral',
    pacing: [0.50, 0.70, 0.80, 0.90, 0.75],
    characterFocus: 0.85, thematicDepth: 0.88, plotComplexity: 0.75, emotionalImpact: 0.90,
    commonTechniques: ['Nostalgia', 'Prosa poética', 'Humanismo', 'Tecnología y alma'],
    endingStyle: 'Reflexivo', bestForGenre: ['sci_fi', 'fantasy'],
    description: 'Ciencia ficción poética y humanista.',
  },
  'Albert Camus': {
    author: 'Albert Camus', nationality: 'France',
    style: 'Existencialismo', typicalStructure: 'Minimalista filosófica',
    pacing: [0.60, 0.75, 0.85, 0.90, 0.65],
    characterFocus: 0.88, thematicDepth: 0.97, plotComplexity: 0.70, emotionalImpact: 0.85,
    commonTechniques: ['Lo absurdo', 'Extranjería', 'Prosa directa', 'Nihilismo activo'],
    endingStyle: 'Existencial', bestForGenre: ['philosophical_fiction', 'literary_fiction'],
    description: 'Exploración del absurdo humano.',
  },
  'Milan Kundera': {
    author: 'Milan Kundera', nationality: 'Czechia',
    style: 'Filosófico Erótico', typicalStructure: 'Ensayo novelado',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.85, thematicDepth: 0.96, plotComplexity: 0.82, emotionalImpact: 0.88,
    commonTechniques: ['Digresiones filosóficas', 'Erotismo', 'Historia checa', 'Reflexión authorial'],
    endingStyle: 'Abierto', bestForGenre: ['literary_fiction', 'philosophical_fiction'],
    description: 'Filosofía y erotismo combinados.',
  },
  'Chimamanda Ngozi Adichie': {
    author: 'Chimamanda Ngozi Adichie', nationality: 'Nigeria',
    style: 'Realismo Contemporáneo', typicalStructure: 'Directa y social',
    pacing: [0.55, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.93, thematicDepth: 0.92, plotComplexity: 0.80, emotionalImpact: 0.90,
    commonTechniques: ['Feminismo africano', 'Raza y clase', 'Voz directa', 'Cultura nigeriana'],
    endingStyle: 'Esperanzador', bestForGenre: ['literary_fiction', 'contemporary'],
    description: 'Voces africanas contemporáneas.',
  },
  'Khaled Hosseini': {
    author: 'Khaled Hosseini', nationality: 'Afghanistan',
    style: 'Drama Emocional', typicalStructure: 'Histórico-personal',
    pacing: [0.50, 0.75, 0.85, 0.95, 0.80],
    characterFocus: 0.94, thematicDepth: 0.88, plotComplexity: 0.78, emotionalImpact: 0.95,
    commonTechniques: ['Redención', 'Padre e hijo', 'Historia afgana', 'Culpa y perdón'],
    endingStyle: 'Emocional', bestForGenre: ['historical_fiction', 'literary_fiction'],
    description: 'Historias emotivas y culturales.',
  },
  'Carlos Ruiz Zafón': {
    author: 'Carlos Ruiz Zafón', nationality: 'Spain',
    style: 'Gótico Literario', typicalStructure: 'Misteriosa y atmosférica',
    pacing: [0.55, 0.80, 0.90, 0.95, 0.70],
    characterFocus: 0.90, thematicDepth: 0.85, plotComplexity: 0.88, emotionalImpact: 0.92,
    commonTechniques: ['Atmósfera barcelonesa', 'Libros y laberintos', 'Secretos del pasado', 'Gothic urbano'],
    endingStyle: 'Misterioso', bestForGenre: ['gothic', 'mystery'],
    description: 'Atmósferas góticas y misteriosas.',
  },
  'Donna Tartt': {
    author: 'Donna Tartt', nationality: 'USA',
    style: 'Literary Thriller', typicalStructure: 'Lenta y densa',
    pacing: [0.40, 0.70, 0.85, 0.95, 0.80],
    characterFocus: 0.92, thematicDepth: 0.93, plotComplexity: 0.90, emotionalImpact: 0.90,
    commonTechniques: ['Construcción atmosférica lenta', 'Arte y obsesión', 'Secreto culpable', 'Riqueza y decadencia'],
    endingStyle: 'Impactante', bestForGenre: ['literary_fiction', 'thriller'],
    description: 'Novelas densas y adictivas.',
  },
  'Elena Ferrante': {
    author: 'Elena Ferrante', nationality: 'Italy',
    style: 'Realismo Íntimo', typicalStructure: 'Autobiográfica y febril',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.95, thematicDepth: 0.90, plotComplexity: 0.75, emotionalImpact: 0.93,
    commonTechniques: ['Amistad femenina', 'Clase social napolitana', 'Ambición y traición', 'Cuerpo y mente'],
    endingStyle: 'Realista', bestForGenre: ['literary_fiction', 'contemporary'],
    description: 'Intimidad y relaciones femeninas.',
  },
  'Zadie Smith': {
    author: 'Zadie Smith', nationality: 'UK',
    style: 'Realismo Multicultural', typicalStructure: 'Coral y social',
    pacing: [0.55, 0.75, 0.85, 0.90, 0.75],
    characterFocus: 0.92, thematicDepth: 0.90, plotComplexity: 0.82, emotionalImpact: 0.88,
    commonTechniques: ['Diversidad cultural', 'Londres multicultural', 'Humor inteligente', 'Clase y raza'],
    endingStyle: 'Abierto', bestForGenre: ['literary_fiction', 'contemporary'],
    description: 'Realismo multicultural contemporáneo.',
  },
  'Ian McEwan': {
    author: 'Ian McEwan', nationality: 'UK',
    style: 'Precisión Psicológica', typicalStructure: 'Tensa y controlada',
    pacing: [0.60, 0.80, 0.90, 0.95, 0.70],
    characterFocus: 0.90, thematicDepth: 0.88, plotComplexity: 0.85, emotionalImpact: 0.90,
    commonTechniques: ['Un momento pivotal', 'Perspectiva múltiple', 'Prosa precisa', 'Moral y consecuencias'],
    endingStyle: 'Impactante', bestForGenre: ['literary_fiction', 'thriller'],
    description: 'Tensión psicológica magistral.',
  },
  'Kazuo Ishiguro': {
    author: 'Kazuo Ishiguro', nationality: 'UK',
    style: 'Minimalismo Emocional', typicalStructure: 'Narrador subterráneo',
    pacing: [0.45, 0.70, 0.85, 0.90, 0.80],
    characterFocus: 0.93, thematicDepth: 0.94, plotComplexity: 0.80, emotionalImpact: 0.92,
    commonTechniques: ['Narrador poco fiable', 'Represión emocional', 'Memoria y arrepentimiento', 'Revelación gradual'],
    endingStyle: 'Melancólico', bestForGenre: ['literary_fiction', 'sci_fi'],
    description: 'Emoción contenida y melancolía.',
  },
  'Alice Munro': {
    author: 'Alice Munro', nationality: 'Canada',
    style: 'Cuento Largo Epifánico', typicalStructure: 'Saltos temporales y epifanía',
    pacing: [0.50, 0.70, 0.80, 0.90, 0.85],
    characterFocus: 0.95, thematicDepth: 0.93, plotComplexity: 0.75, emotionalImpact: 0.94,
    commonTechniques: ['Epifanías tardías', 'Vida ordinaria', 'Saltos en el tiempo', 'Perspectiva femenina'],
    endingStyle: 'Sutil', bestForGenre: ['literary_fiction', 'contemporary'],
    description: 'Maestra del relato corto profundo.',
  },
  'Orhan Pamuk': {
    author: 'Orhan Pamuk', nationality: 'Turkey',
    style: 'Cultural e Histórico', typicalStructure: 'Reflexiva y cultural',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.75],
    characterFocus: 0.88, thematicDepth: 0.92, plotComplexity: 0.85, emotionalImpact: 0.85,
    commonTechniques: ['Cultura turca', 'Oriente y Occidente', 'Melancolía (hüzün)', 'Pintura y escritura'],
    endingStyle: 'Poético', bestForGenre: ['literary_fiction', 'historical_fiction'],
    description: 'Fusión de historia y cultura turca.',
  },
  'Mario Vargas Llosa': {
    author: 'Mario Vargas Llosa', nationality: 'Peru',
    style: 'Realismo Político', typicalStructure: 'Compleja y coral',
    pacing: [0.55, 0.80, 0.90, 0.95, 0.75],
    characterFocus: 0.90, thematicDepth: 0.90, plotComplexity: 0.88, emotionalImpact: 0.88,
    commonTechniques: ['Estructuras temporales complejas', 'Política latinoamericana', 'Cajas chinas', 'Machismo y poder'],
    endingStyle: 'Político', bestForGenre: ['literary_fiction', 'political_fiction'],
    description: 'Narrativa política ambiciosa.',
  },
  'Paul Auster': {
    author: 'Paul Auster', nationality: 'USA',
    style: 'Metaficción', typicalStructure: 'Laberíntica e identitaria',
    pacing: [0.55, 0.75, 0.85, 0.90, 0.70],
    characterFocus: 0.85, thematicDepth: 0.90, plotComplexity: 0.92, emotionalImpact: 0.82,
    commonTechniques: ['Identidad y azar', 'Nueva York como personaje', 'Metaficción', 'Escritores como protagonistas'],
    endingStyle: 'Abierto', bestForGenre: ['literary_fiction', 'noir'],
    description: 'Identidad y azar en la ciudad.',
  },
  'Jhumpa Lahiri': {
    author: 'Jhumpa Lahiri', nationality: 'India/USA',
    style: 'Inmigración Íntima', typicalStructure: 'Realista y sutil',
    pacing: [0.50, 0.70, 0.80, 0.90, 0.80],
    characterFocus: 0.93, thematicDepth: 0.88, plotComplexity: 0.75, emotionalImpact: 0.90,
    commonTechniques: ['Diáspora india', 'Identidad bicultural', 'Familia y pertenencia', 'Prosa contenida'],
    endingStyle: 'Sutil', bestForGenre: ['literary_fiction', 'contemporary'],
    description: 'La experiencia inmigrante desde adentro.',
  },
  // ── Clásicos ─────────────────────────────────────────────────────────────
  'Miguel de Cervantes': {
    author: 'Miguel de Cervantes', nationality: 'Spain',
    style: 'Satírico y Moderno', typicalStructure: 'Episódica y metaliteraria',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.95, thematicDepth: 0.92, plotComplexity: 0.88, emotionalImpact: 0.85,
    commonTechniques: ['Ironía', 'Meta-ficción', 'Personajes duales', 'Realidad vs ilusión'],
    endingStyle: 'Abierto e irónico', bestForGenre: ['satire', 'literary_fiction'],
    description: 'Fundador de la novela moderna con humor y profundidad.',
  },
  'William Shakespeare': {
    author: 'William Shakespeare', nationality: 'England',
    style: 'Dramático y Poético', typicalStructure: 'Tragedia o Comedia en 5 actos',
    pacing: [0.55, 0.80, 0.90, 1.00, 0.70],
    characterFocus: 0.97, thematicDepth: 0.95, plotComplexity: 0.85, emotionalImpact: 0.96,
    commonTechniques: ['Soliloquios', 'Tragedia catártica', 'Paralelismo de tramas', 'Lenguaje poético'],
    endingStyle: 'Trágico o armónico', bestForGenre: ['drama', 'literary_fiction'],
    description: 'Maestro del drama humano y lenguaje poético.',
  },
  'Victor Hugo': {
    author: 'Victor Hugo', nationality: 'France',
    style: 'Romanticismo Épico', typicalStructure: 'Épica social',
    pacing: [0.45, 0.75, 0.85, 0.95, 0.80],
    characterFocus: 0.90, thematicDepth: 0.93, plotComplexity: 0.82, emotionalImpact: 0.94,
    commonTechniques: ['Grandes descripciones históricas', 'Redención', 'Justicia social', 'Figuras heroicas'],
    endingStyle: 'Redentor', bestForGenre: ['historical_fiction', 'literary_fiction'],
    description: 'Novelas monumentales con fuerte mensaje social.',
  },
  'Charles Dickens': {
    author: 'Charles Dickens', nationality: 'England',
    style: 'Realismo Social', typicalStructure: 'Serial y coral',
    pacing: [0.55, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.93, thematicDepth: 0.88, plotComplexity: 0.80, emotionalImpact: 0.92,
    commonTechniques: ['Personajes excéntricos y memorables', 'Crítica al sistema', 'Infancia en peligro', 'Coincidencias narrativas'],
    endingStyle: 'Justo y redentor', bestForGenre: ['historical_fiction', 'literary_fiction'],
    description: 'Crítica social con personajes memorables.',
  },
  'Honoré de Balzac': {
    author: 'Honoré de Balzac', nationality: 'France',
    style: 'Realismo Total', typicalStructure: 'Comedia Humana',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.75],
    characterFocus: 0.94, thematicDepth: 0.90, plotComplexity: 0.88, emotionalImpact: 0.85,
    commonTechniques: ['Gran fresco social', 'Ambición y dinero', 'Personajes recurrentes', 'Descripción total'],
    endingStyle: 'Realista', bestForGenre: ['literary_fiction', 'historical_fiction'],
    description: 'Ambicioso retrato de la sociedad francesa.',
  },
  'Gustave Flaubert': {
    author: 'Gustave Flaubert', nationality: 'France',
    style: 'Realismo Preciso', typicalStructure: 'Perfecta y controlada',
    pacing: [0.50, 0.70, 0.80, 0.90, 0.80],
    characterFocus: 0.92, thematicDepth: 0.93, plotComplexity: 0.85, emotionalImpact: 0.88,
    commonTechniques: ['Le mot juste', 'Estilo indirecto libre', 'Ilusión novelesca', 'Ironía sutil'],
    endingStyle: 'Irónico', bestForGenre: ['literary_fiction'],
    description: 'Perfeccionismo estilístico extremo.',
  },
  'Oscar Wilde': {
    author: 'Oscar Wilde', nationality: 'Ireland',
    style: 'Satírico y Estético', typicalStructure: 'Ingeniosa y dialogada',
    pacing: [0.60, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.88, thematicDepth: 0.85, plotComplexity: 0.78, emotionalImpact: 0.82,
    commonTechniques: ['Diálogos ingeniosos', 'Paradojas epigráficas', 'Crítica a la aristocracia', 'Dandismo estético'],
    endingStyle: 'Irónico', bestForGenre: ['satire', 'literary_fiction'],
    description: 'Elegancia y crítica social con ingenio.',
  },
  'George Eliot': {
    author: 'George Eliot', nationality: 'England',
    style: 'Realismo Psicológico', typicalStructure: 'Profunda y moral',
    pacing: [0.50, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.95, thematicDepth: 0.94, plotComplexity: 0.85, emotionalImpact: 0.90,
    commonTechniques: ['Análisis moral riguroso', 'Simpatía narrativa', 'Contexto social amplio', 'Personajes complejos'],
    endingStyle: 'Reflexivo', bestForGenre: ['literary_fiction', 'historical_fiction'],
    description: 'Profundidad psicológica y ética.',
  },
  'Thomas Hardy': {
    author: 'Thomas Hardy', nationality: 'England',
    style: 'Trágico Rural', typicalStructure: 'Fatalista',
    pacing: [0.50, 0.75, 0.85, 0.95, 0.65],
    characterFocus: 0.90, thematicDepth: 0.88, plotComplexity: 0.80, emotionalImpact: 0.92,
    commonTechniques: ['Destino cruel', 'Paisaje como presagio', 'Clase social y amor', 'Ironía del destino'],
    endingStyle: 'Trágico', bestForGenre: ['literary_fiction', 'historical_fiction'],
    description: 'Pesimismo y fatalismo en el campo inglés.',
  },
  'Javier Marías': {
    author: 'Javier Marías', nationality: 'Spain',
    style: 'Reflexivo y Digresivo', typicalStructure: 'Digresiva y filosófica',
    pacing: [0.40, 0.65, 0.80, 0.90, 0.85],
    characterFocus: 0.90, thematicDepth: 0.95, plotComplexity: 0.88, emotionalImpact: 0.85,
    commonTechniques: ['Frases larguísimas', 'Digresiones filosóficas', 'Tiempo y espera', 'Narrador que duda'],
    endingStyle: 'Abierto', bestForGenre: ['literary_fiction'],
    description: 'Estilo elegante y meditativo.',
  },
  'Arturo Pérez-Reverte': {
    author: 'Arturo Pérez-Reverte', nationality: 'Spain',
    style: 'Aventura Histórica', typicalStructure: 'Clásica de capa y espada',
    pacing: [0.55, 0.80, 0.90, 0.95, 0.75],
    characterFocus: 0.88, thematicDepth: 0.80, plotComplexity: 0.85, emotionalImpact: 0.85,
    commonTechniques: ['Aventura y acción', 'Historia española', 'Cinismo', 'Personajes duros'],
    endingStyle: 'Cínico', bestForGenre: ['historical_fiction', 'thriller'],
    description: 'Aventuras históricas con cinismo inteligente.',
  },
  'Émile Zola': {
    author: 'Émile Zola', nationality: 'France',
    style: 'Naturalismo', typicalStructure: 'Determinista y científica',
    pacing: [0.55, 0.80, 0.90, 0.95, 0.70],
    characterFocus: 0.85, thematicDepth: 0.90, plotComplexity: 0.82, emotionalImpact: 0.88,
    commonTechniques: ['Determinismo social', 'Investigación documental', 'Herencia y ambiente', 'Descripción minuciosa'],
    endingStyle: 'Pesimista', bestForGenre: ['literary_fiction', 'historical_fiction'],
    description: 'Novelas científicas y sociales.',
  },
  'Dante Alighieri': {
    author: 'Dante Alighieri', nationality: 'Italy',
    style: 'Alegórico', typicalStructure: 'Viaje alegórico en tres reinos',
    pacing: [0.60, 0.80, 0.90, 0.95, 0.85],
    characterFocus: 0.85, thematicDepth: 0.98, plotComplexity: 0.90, emotionalImpact: 0.92,
    commonTechniques: ['Alegoría', 'Guía espiritual', 'Cosmología medieval', 'Amor platónico'],
    endingStyle: 'Redentor', bestForGenre: ['literary_fiction', 'fantasy'],
    description: 'Viaje alegórico por el infierno, purgatorio y paraíso.',
  },
  'Johann Wolfgang von Goethe': {
    author: 'Johann Wolfgang von Goethe', nationality: 'Germany',
    style: 'Romanticismo / Bildungsroman', typicalStructure: 'Formación del individuo',
    pacing: [0.45, 0.75, 0.85, 0.90, 0.80],
    characterFocus: 0.93, thematicDepth: 0.94, plotComplexity: 0.85, emotionalImpact: 0.90,
    commonTechniques: ['Viaje de formación', 'Naturaleza y espíritu', 'Fausto y pactos', 'Idealismo alemán'],
    endingStyle: 'Iluminador', bestForGenre: ['literary_fiction', 'philosophical_fiction'],
    description: 'Viaje de formación del individuo.',
  },
  'Homer': {
    author: 'Homer', nationality: 'Ancient Greece',
    style: 'Épica Oral', typicalStructure: 'Épica heroica en medias res',
    pacing: [0.50, 0.80, 0.90, 0.95, 0.85],
    characterFocus: 0.90, thematicDepth: 0.85, plotComplexity: 0.80, emotionalImpact: 0.88,
    commonTechniques: ['In medias res', 'Epítetos épicos', 'Intervención divina', 'Catálogos y arengas'],
    endingStyle: 'Heroico', bestForGenre: ['fantasy', 'literary_fiction'],
    description: 'Fundador de la narrativa épica occidental.',
  },
  'D.H. Lawrence': {
    author: 'D.H. Lawrence', nationality: 'England',
    style: 'Sensual y Psicológico', typicalStructure: 'Intensa y liberadora',
    pacing: [0.55, 0.80, 0.90, 0.95, 0.75],
    characterFocus: 0.92, thematicDepth: 0.90, plotComplexity: 0.80, emotionalImpact: 0.93,
    commonTechniques: ['Sexualidad como liberación', 'Clase obrera inglesa', 'Instinto vs civilización', 'Descripción sensorial'],
    endingStyle: 'Liberador', bestForGenre: ['literary_fiction'],
    description: 'Exploración de instintos y relaciones.',
  },
  'F. Scott Fitzgerald': {
    author: 'F. Scott Fitzgerald', nationality: 'USA',
    style: 'Jazz Age', typicalStructure: 'Ascenso trágico',
    pacing: [0.50, 0.75, 0.85, 0.95, 0.70],
    characterFocus: 0.90, thematicDepth: 0.88, plotComplexity: 0.78, emotionalImpact: 0.92,
    commonTechniques: ['Sueño americano', 'Prosa lírica', 'Nostalgia y decadencia', 'Narrador observador'],
    endingStyle: 'Trágico', bestForGenre: ['literary_fiction', 'historical_fiction'],
    description: 'Decadencia del sueño americano.',
  },
  'Truman Capote': {
    author: 'Truman Capote', nationality: 'USA',
    style: 'Non-Fiction Novel', typicalStructure: 'Periodística literaria',
    pacing: [0.60, 0.80, 0.90, 0.95, 0.80],
    characterFocus: 0.88, thematicDepth: 0.85, plotComplexity: 0.85, emotionalImpact: 0.88,
    commonTechniques: ['True crime literario', 'Investigación periodística', 'Prosa elegante', 'Humanización criminal'],
    endingStyle: 'Impactante', bestForGenre: ['thriller', 'literary_fiction'],
    description: 'Maestro del true crime literario.',
  },
  'John Steinbeck': {
    author: 'John Steinbeck', nationality: 'USA',
    style: 'Realismo Social Americano', typicalStructure: 'Épica rural',
    pacing: [0.50, 0.75, 0.85, 0.95, 0.75],
    characterFocus: 0.90, thematicDepth: 0.90, plotComplexity: 0.82, emotionalImpact: 0.90,
    commonTechniques: ['Gran Depresión', 'Solidaridad de clase', 'Naturalismo', 'Personajes trabajadores'],
    endingStyle: 'Trágico', bestForGenre: ['literary_fiction', 'historical_fiction'],
    description: 'Historias de la clase trabajadora americana.',
  },
  'Federico García Lorca': {
    author: 'Federico García Lorca', nationality: 'Spain',
    style: 'Poético y Trágico', typicalStructure: 'Simbólica y dramática',
    pacing: [0.55, 0.80, 0.90, 0.95, 0.70],
    characterFocus: 0.92, thematicDepth: 0.93, plotComplexity: 0.75, emotionalImpact: 0.95,
    commonTechniques: ['Simbolismo flamenco', 'Duende', 'Destino y tierra', 'Pasión y muerte'],
    endingStyle: 'Trágico', bestForGenre: ['drama', 'literary_fiction'],
    description: 'Pasión, muerte y folklore andaluz.',
  },
  'Yuval Noah Harari': {
    author: 'Yuval Noah Harari', nationality: 'Israel',
    style: 'Ensayo Narrativo', typicalStructure: 'No ficción de largo aliento',
    pacing: [0.60, 0.80, 0.85, 0.90, 0.85],
    characterFocus: 0.60, thematicDepth: 0.98, plotComplexity: 0.85, emotionalImpact: 0.80,
    commonTechniques: ['Historia global', 'Saltos temporales enormes', 'Paradojas intelectuales', 'Argumento provocador'],
    endingStyle: 'Reflexivo', bestForGenre: ['non_fiction', 'philosophical_fiction'],
    description: 'Narrativa histórica y filosófica a escala humana.',
  },
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Case-insensitive partial-name lookup with genre fallback. */
export function getAuthorStyle(name: string, genreFallback?: string): AuthorNarrativeStyle {
  const key = name.trim().toLowerCase();

  // Exact key match
  const directMatch = Object.keys(AUTHOR_STYLES).find(
    k => k.toLowerCase() === key
  );
  if (directMatch) return AUTHOR_STYLES[directMatch];

  // Partial match (e.g. "Kafka" → "Franz Kafka")
  const partialMatch = Object.keys(AUTHOR_STYLES).find(
    k => k.toLowerCase().includes(key) || key.includes(k.toLowerCase())
  );
  if (partialMatch) return AUTHOR_STYLES[partialMatch];

  // Genre-based best match
  if (genreFallback) {
    const g = genreFallback.toLowerCase();
    const genreMatch = Object.values(AUTHOR_STYLES).find(
      a => a.bestForGenre.some(bg => bg.toLowerCase().includes(g) || g.includes(bg.toLowerCase()))
    );
    if (genreMatch) return genreMatch;
  }

  // Default: García Márquez
  return AUTHOR_STYLES['Gabriel García Márquez'];
}

/** Returns all authors that match a given genre key. */
export function getAuthorsForGenre(genre: string): AuthorNarrativeStyle[] {
  const g = genre.toLowerCase();
  return Object.values(AUTHOR_STYLES).filter(
    a => a.bestForGenre.some(bg => bg.toLowerCase().includes(g) || g.includes(bg.toLowerCase()))
  );
}

/** All author names, sorted alphabetically. */
export function listAuthorNames(): string[] {
  return Object.keys(AUTHOR_STYLES).sort();
}
