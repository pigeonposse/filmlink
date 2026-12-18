/**
 * generate-analysis-pdf.ts  —  Filmlink Novel Analysis Report
 *
 * Design: minimal, all-white, no heavy black bands.
 * Branding: Filmlink + logo watermark on every page.
 * i18n: labels adapt to the novel's detected language.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import type { AnalysisReport } from '@/lib/services/novel-analysis';
import { tensionAreaChart, chapterBarChart, actBalanceChart, characterActMatrix } from './charts';
import { materialize } from '@/lib/pipeline/generation-phase';
import { SNYDER_BEATS, SNYDER_GENRES } from '@/lib/lenses/craft-canon';

/** Normalise an act label to I / II / III. */
function actIndex(label: string): number {
  const s = (label || '').toLowerCase();
  if (/(\b3\b|iii|tercer|third|tres)/.test(s)) return 2;
  if (/(\b2\b|ii|segund|second|dos|medio|mid)/.test(s)) return 1;
  return 0;
}

// ── Palette (minimal / white) ─────────────────────────────────────────────────
const INK       = '#1A1A1A';
const DARK      = '#333333';
const GRAY      = '#666666';
const LIGHT     = '#999999';
const RULE      = '#E5E5E5';
const BG_CARD   = '#F7F7F7';
const WHITE     = '#FFFFFF';
const ACCENT    = '#2C2C2C';

// ── A4 + premium margins ──────────────────────────────────────────────────────
const PW     = 595.28;
const PH     = 841.89;
const MARGIN = 56;          // left / right
const MARGIN_TOP    = 70;   // top breathing room
const MARGIN_BOTTOM = 64;   // bottom breathing room
const CONTENT_BOTTOM = PH - MARGIN_BOTTOM;
const CW     = PW - MARGIN * 2;

// ── i18n ──────────────────────────────────────────────────────────────────────
const T: Record<string, Record<string, string>> = {
  es: {
    brand: 'FILMLINK',
    report_type: 'INFORME DE ANÁLISIS DE NOVELA',
    report_title: 'Informe de Análisis',
    score_label: 'VALORACIÓN',
    assessment_high: 'Narrativa Sólida',
    assessment_mid: 'Base Prometedora',
    assessment_low: 'En Desarrollo',
    assessment_weak: 'Requiere Revisión Estructural',
    dramatic_arc: 'Arco Dramático',
    dramatic_arc_sub: 'Estructura, puntos de giro y momentum narrativo',
    current_state: 'Estado Actual',
    strengths: 'Fortalezas',
    weaknesses: 'Debilidades',
    recommendations: 'Recomendaciones',
    character_balance: 'Equilibrio de Personajes',
    tension_map: 'Mapa de Tensión',
    tension_map_sub: 'Curva de tensión dramática a lo largo del manuscrito',
    peak_tension: 'Momentos de Máxima Tensión',
    tension_valleys: 'Valles de Tensión',
    pacing_issues: 'Problemas de Ritmo',
    voice_style: 'Voz y Estilo',
    voice_style_sub: 'Calidad prosa, perspectiva narrativa y diálogo',
    perspective: 'PERSPECTIVA NARRATIVA',
    dialogue: 'CALIDAD DEL DIÁLOGO',
    prose_quality: 'Calidad de la Prosa',
    style_recs: 'Recomendaciones de Estilo',
    theme_analysis: 'Análisis Temático',
    theme_analysis_sub: 'Temas centrales, motivos y arquitectura simbólica',
    central_theme: 'TEMA CENTRAL',
    secondary_themes: 'Temas Secundarios',
    symbolic_elements: 'Elementos Simbólicos',
    thematic_coherence: 'Coherencia Temática',
    scene_breakdown: 'Desglose de Escenas',
    scene_breakdown_sub: 'Momentos estructurales pivotales en los tres actos',
    opening: 'Análisis de Apertura',
    opening_sub: 'Fuerza del gancho, ritmo del primer capítulo y contrato con el lector',
    hook_strength: 'Fuerza del Gancho',
    hook_exceptional: 'Apertura excepcional',
    hook_effective: 'Gancho efectivo',
    hook_moderate: 'Gancho moderado',
    hook_weak: 'Apertura débil',
    hook_verdict: 'Veredicto del Gancho',
    first_chapter: 'RITMO DEL PRIMER CAPÍTULO',
    reader_contract: 'CONTRATO CON EL LECTOR',
    comp_analysis: 'Análisis Comparativo',
    comp_analysis_sub: 'Posicionamiento de mercado, títulos comparables y audiencia',
    market_positioning: 'POSICIONAMIENTO DE MERCADO',
    target_audience: 'AUDIENCIA OBJETIVO',
    comp_titles: 'Títulos Comparables',
    conventions_followed: 'Convenciones del Género Seguidas',
    conventions_subverted: 'Convenciones Subvertidas',
    key_improvements: 'Oportunidades Clave de Mejora',
    key_improvements_sub: 'Objetivos de desarrollo priorizados',
    action_plan: 'Plan de Reescritura',
    action_plan_sub: 'Pasos concretos para elevar este manuscrito',
    immediate_priorities: 'Prioridades Inmediatas (Alto Impacto)',
    priority_n: 'PRIORIDAD',
    expected_impact: 'Impacto esperado',
    structural_rewrites: 'Reescrituras Estructurales',
    line_edit: 'Áreas de Edición de Línea',
    line_edit_sub: 'Objetivos de mejora a nivel de prosa y oración',
    scenes_strengthen: 'Escenas a Fortalecer',
    chapter_scores: 'Puntuación por Capítulos',
    chapter_scores_sub: 'Análisis individual de cada capítulo detectado',
    chapter_n: 'Capítulo',
    perfect: 'PERFECTO',
    improvement_ideas: 'IDEAS DE MEJORA',
    exec_summary: 'Resumen Ejecutivo',
    back_tagline: 'Análisis narrativo con IA',
    back_url: 'filmlink.pigeonposse.com',
    protagonist: 'Protagonista',
    antagonist: 'Antagonista',
    supporting: 'Secundario',
    by: 'por',
    pages: 'p.',
    tension: 'tensión',
    act: 'Acto',
    elevation: 'Cómo Potenciar tu Obra',
    elevation_sub: 'Recomendaciones concretas para elevar los puntos más flojos',
    elevation_reco: 'Recomendación',
    prio_high: 'Prioridad alta', prio_mid: 'Prioridad media', prio_low: 'Prioridad baja',
    prof_assessment: 'Valoración Profesional', prof_assessment_sub: 'Las dimensiones críticas de la obra, evaluadas en profundidad',
    pa_climax: 'Clímax y resolución', pa_suspense: 'Suspense, anticipación y payoff', pa_motifs: 'Motivos recurrentes y símbolos',
    pa_time: 'Uso del tiempo', pa_balance: 'Descripción vs acción vs diálogo', pa_devices: 'Figuras retóricas y recursos',
    pa_originality: 'Originalidad', pa_coherence: 'Coherencia interna', pa_impact: 'Impacto emocional e intelectual',
    pa_value: 'Valor artístico, literario y comercial', pa_scores: 'Puntuaciones (0-100)', pa_commercial: 'Comercial',
    craft: 'Auditoría de Oficio Narrativo', craft_sub: 'Premisa, género, mapa de beats, protagonista, final y disciplina de prosa',
    cr_theme: 'Tema', cr_premise: 'Premisa', cr_logline: 'Logline', cr_logline_new: 'Logline reescrito (propuesta)',
    cr_genre: 'Género', cr_ingredients: 'Ingredientes obligatorios', cr_conventions: 'Convenciones del género',
    cr_acts: 'Proporción de actos (ideal 25 / 50 / 25)', cr_beats: 'Mapa de beats (estructura en 15 puntos)',
    cr_found: 'presente', cr_missing: 'ausente', cr_expected: 'esperado', cr_actual: 'real',
    cr_protagonist: 'Protagonista en profundidad', cr_wants: 'Quiere', cr_needs: 'Necesita', cr_stakes: 'Lo que está en juego',
    cr_flaw: 'Defecto', cr_sabotage: 'Autosabotaje', cr_moral: 'Conflicto moral', cr_agency: 'Capacidad de acción',
    cr_ending: 'Diagnóstico del final', cr_alt_endings: 'Finales alternativos para probar',
    cr_m_rushed: 'Final acelerado', cr_m_disconnected: 'Final desconectado del conflicto', cr_m_abrupt: 'Final cortante', cr_m_deus: 'Deus ex machina',
    cr_prose: 'Disciplina de prosa', cr_passive: 'Voz pasiva', cr_adverbs: 'Adverbios', cr_cliches: 'Clichés y figuras gastadas', cr_first_par: 'Primer párrafo',
    cr_scores: 'Puntuaciones de oficio (0-100)', cr_premise_s: 'Premisa', cr_structure_s: 'Estructura', cr_character_s: 'Personaje', cr_ending_s: 'Final', cr_prose_s: 'Prosa',
    cr_actions: 'Las 5 acciones de mayor impacto',
    cr_measured: 'Medido por código (aproximado)', cr_m_sentence: 'frase media', cr_m_words: 'palabras', cr_m_long: 'frases largas (+30)', cr_m_dialogue: 'diálogo', cr_m_passive: 'pasivas /1000', cr_m_adverbs: 'adverbios /1000', cr_m_diversity: 'diversidad léxica', cr_m_overused: 'Palabras más repetidas',
    act_balance: 'Equilibrio de intensidad en los tres actos',
    char_acts: 'Presencia de personajes a lo largo de los tres actos',
    chapter_power: 'Nivel de potencia por capítulo',
    char_recs: 'Recomendaciones de Personajes',
    char_profiles: 'Perfiles de Personaje',
    char_profiles_sub: 'Retrato en profundidad de cada figura central',
    pf_motivation: 'MOTIVACIÓN',
    pf_arc: 'ARCO',
    pf_relationships: 'RELACIONES',
    pf_assessment: 'VALORACIÓN',
    subplots: 'Tramas Secundarias',
    subplots_sub: 'Hilos narrativos paralelos y su integración',
    sp_involves: 'PERSONAJES',
    sp_integration: 'INTEGRACIÓN',
    sp_payoff: 'RESOLUCIÓN',
    sp_reco: 'RECOMENDACIÓN',
    settings: 'Espacios y Ambientación',
    settings_sub: 'Lugares, mundo y atmósfera de la novela',
    st_atmosphere: 'ATMÓSFERA',
    st_function: 'FUNCIÓN NARRATIVA',
    st_vividness: 'Nitidez',
    rhythm: 'Ritmo y Cadencia',
    rhythm_sub: 'Aceleración, pausa y flujo de la lectura',
    rh_fast: 'Secciones que Aceleran',
    rh_slow: 'Secciones que se Demoran',
    rh_flow: 'FLUJO ENTRE ESCENAS',
    rh_reco: 'Recomendaciones de Ritmo',
    cinema_layer: 'Capa Cinematográfica',
    cinema_layer_sub: 'Tu novela vista por el ojo de un director de cine',
    cl_top_scenes: 'Escenas Más Cinematográficas',
    cl_why: 'POR QUÉ FUNCIONA EN PANTALLA',
    cl_staging: 'PUESTA EN ESCENA',
    cl_motifs: 'Motivos Visuales',
    cl_reco: 'Cómo Realzar las Escenas',
    poetry_layer: 'Capa Poética',
    poetry_layer_sub: 'El simbolismo y la intensidad lírica ocultos en tu prosa',
    pl_fragments: 'Fragmentos Luminosos',
    pl_why: 'CUALIDAD POÉTICA',
    pl_symbolism: 'Simbolismo',
    pl_imagery: 'Imágenes Más Potentes',
    pl_reco: 'Cómo Amplificar la Poesía',
  },
  en: {
    brand: 'FILMLINK',
    report_type: 'NOVEL ANALYSIS REPORT',
    report_title: 'Novel Analysis Report',
    score_label: 'SCORE',
    assessment_high: 'Strong Narrative',
    assessment_mid: 'Solid Foundation',
    assessment_low: 'Work in Progress',
    assessment_weak: 'Needs Structural Work',
    dramatic_arc: 'Dramatic Arc',
    dramatic_arc_sub: 'Story structure, turning points, and narrative momentum',
    current_state: 'Current State',
    strengths: 'Strengths',
    weaknesses: 'Weaknesses',
    recommendations: 'Recommendations',
    character_balance: 'Character Balance',
    tension_map: 'Tension Map',
    tension_map_sub: 'Dramatic tension curve across the full manuscript',
    peak_tension: 'Peak Tension Moments',
    tension_valleys: 'Tension Valleys',
    pacing_issues: 'Pacing Issues',
    voice_style: 'Voice & Style',
    voice_style_sub: 'Prose quality, narrative perspective, and dialogue craft',
    perspective: 'NARRATIVE PERSPECTIVE',
    dialogue: 'DIALOGUE QUALITY',
    prose_quality: 'Prose Quality Assessment',
    style_recs: 'Style Recommendations',
    theme_analysis: 'Theme Analysis',
    theme_analysis_sub: 'Central themes, motifs, and symbolic architecture',
    central_theme: 'CENTRAL THEME',
    secondary_themes: 'Secondary Themes',
    symbolic_elements: 'Symbolic Elements',
    thematic_coherence: 'Thematic Coherence',
    scene_breakdown: 'Scene Breakdown',
    scene_breakdown_sub: 'Pivotal structural moments across all three acts',
    opening: 'Opening Assessment',
    opening_sub: 'Hook strength, first chapter pacing, and reader contract',
    hook_strength: 'Hook Strength',
    hook_exceptional: 'Exceptional opening',
    hook_effective: 'Effective hook',
    hook_moderate: 'Moderate hook',
    hook_weak: 'Weak opening',
    hook_verdict: 'Hook Verdict',
    first_chapter: 'FIRST CHAPTER PACING',
    reader_contract: 'READER CONTRACT',
    comp_analysis: 'Comparative Analysis',
    comp_analysis_sub: 'Market positioning, comp titles, and audience',
    market_positioning: 'MARKET POSITIONING',
    target_audience: 'TARGET AUDIENCE',
    comp_titles: 'Comparable Titles',
    conventions_followed: 'Genre Conventions Followed',
    conventions_subverted: 'Conventions Subverted',
    key_improvements: 'Key Improvement Opportunities',
    key_improvements_sub: 'Prioritized development targets',
    action_plan: 'Rewrite Action Plan',
    action_plan_sub: 'Concrete steps to elevate this manuscript to publication quality',
    immediate_priorities: 'Immediate Priorities (High Impact)',
    priority_n: 'PRIORITY',
    expected_impact: 'Expected impact',
    structural_rewrites: 'Structural Rewrites',
    line_edit: 'Line Edit Focus Areas',
    line_edit_sub: 'Granular prose and sentence-level improvement targets',
    scenes_strengthen: 'Scenes to Strengthen',
    chapter_scores: 'Chapter Scores',
    chapter_scores_sub: 'Individual assessment of each detected chapter',
    chapter_n: 'Chapter',
    perfect: 'PERFECT',
    improvement_ideas: 'IMPROVEMENT IDEAS',
    exec_summary: 'Executive Summary',
    back_tagline: 'AI-powered narrative analysis',
    back_url: 'filmlink.pigeonposse.com',
    protagonist: 'Protagonist',
    antagonist: 'Antagonist',
    supporting: 'Supporting',
    by: 'by',
    pages: 'pp.',
    tension: 'tension',
    act: 'Act',
    elevation: 'How to Elevate Your Work',
    elevation_sub: 'Concrete recommendations to strengthen the weakest points',
    elevation_reco: 'Recommendation',
    prio_high: 'High priority', prio_mid: 'Medium priority', prio_low: 'Low priority',
    prof_assessment: 'Professional Assessment', prof_assessment_sub: 'The work\'s critical dimensions, assessed in depth',
    pa_climax: 'Climax & resolution', pa_suspense: 'Suspense, anticipation & payoff', pa_motifs: 'Recurring motifs & symbols',
    pa_time: 'Time handling', pa_balance: 'Description vs action vs dialogue', pa_devices: 'Rhetorical figures & devices',
    pa_originality: 'Originality', pa_coherence: 'Internal coherence', pa_impact: 'Emotional & intellectual impact',
    pa_value: 'Artistic, literary & commercial value', pa_scores: 'Scores (0-100)', pa_commercial: 'Commercial',
    craft: 'Craft Audit', craft_sub: 'Premise, genre, beat map, protagonist, ending and prose discipline',
    cr_theme: 'Theme', cr_premise: 'Premise', cr_logline: 'Logline', cr_logline_new: 'Rewritten logline (proposal)',
    cr_genre: 'Genre', cr_ingredients: 'Required ingredients', cr_conventions: 'Genre conventions',
    cr_acts: 'Act proportions (ideal 25 / 50 / 25)', cr_beats: 'Beat map (15-point structure)',
    cr_found: 'present', cr_missing: 'missing', cr_expected: 'expected', cr_actual: 'actual',
    cr_protagonist: 'Protagonist in depth', cr_wants: 'Wants', cr_needs: 'Needs', cr_stakes: 'Stakes',
    cr_flaw: 'Flaw', cr_sabotage: 'Self-sabotage', cr_moral: 'Moral conflict', cr_agency: 'Agency',
    cr_ending: 'Ending diagnosis', cr_alt_endings: 'Alternative endings to test',
    cr_m_rushed: 'Rushed ending', cr_m_disconnected: 'Ending disconnected from the conflict', cr_m_abrupt: 'Abrupt ending', cr_m_deus: 'Deus ex machina',
    cr_prose: 'Prose discipline', cr_passive: 'Passive voice', cr_adverbs: 'Adverbs', cr_cliches: 'Clichés and stock figures', cr_first_par: 'First paragraph',
    cr_scores: 'Craft scores (0-100)', cr_premise_s: 'Premise', cr_structure_s: 'Structure', cr_character_s: 'Character', cr_ending_s: 'Ending', cr_prose_s: 'Prose',
    cr_actions: 'The 5 highest-impact actions',
    cr_measured: 'Measured by code (approximate)', cr_m_sentence: 'avg sentence', cr_m_words: 'words', cr_m_long: 'long sentences (30+)', cr_m_dialogue: 'dialogue', cr_m_passive: 'passive /1000', cr_m_adverbs: 'adverbs /1000', cr_m_diversity: 'lexical diversity', cr_m_overused: 'Most repeated words',
    act_balance: 'Intensity balance across the three acts',
    char_acts: 'Character presence across the three acts',
    chapter_power: 'Power level per chapter',
    char_recs: 'Character Recommendations',
    char_profiles: 'Character Profiles',
    char_profiles_sub: 'In-depth portrait of each central figure',
    pf_motivation: 'MOTIVATION',
    pf_arc: 'ARC',
    pf_relationships: 'RELATIONSHIPS',
    pf_assessment: 'ASSESSMENT',
    subplots: 'Subplots',
    subplots_sub: 'Parallel narrative threads and their integration',
    sp_involves: 'CHARACTERS',
    sp_integration: 'INTEGRATION',
    sp_payoff: 'PAYOFF',
    sp_reco: 'RECOMMENDATION',
    settings: 'Settings & Atmosphere',
    settings_sub: 'Locations, world, and the novel\'s atmosphere',
    st_atmosphere: 'ATMOSPHERE',
    st_function: 'NARRATIVE FUNCTION',
    st_vividness: 'Vividness',
    rhythm: 'Rhythm & Pacing',
    rhythm_sub: 'Acceleration, pause, and the flow of reading',
    rh_fast: 'Sections That Accelerate',
    rh_slow: 'Sections That Slow',
    rh_flow: 'SCENE-TO-SCENE FLOW',
    rh_reco: 'Pacing Recommendations',
    cinema_layer: 'Cinematic Layer',
    cinema_layer_sub: 'Your novel seen through a film director\'s eye',
    cl_top_scenes: 'Most Cinematic Scenes',
    cl_why: 'WHY IT WORKS ON SCREEN',
    cl_staging: 'STAGING',
    cl_motifs: 'Visual Motifs',
    cl_reco: 'How to Heighten Scenes',
    poetry_layer: 'Poetic Layer',
    poetry_layer_sub: 'The symbolism and lyric intensity hiding in your prose',
    pl_fragments: 'Luminous Fragments',
    pl_why: 'POETIC QUALITY',
    pl_symbolism: 'Symbolism',
    pl_imagery: 'Strongest Imagery',
    pl_reco: 'How to Amplify the Poetry',
  },
  fr: {
    brand: 'FILMLINK',
    report_type: 'RAPPORT D\'ANALYSE DE ROMAN',
    report_title: 'Rapport d\'Analyse',
    score_label: 'ÉVALUATION',
    assessment_high: 'Récit Solide',
    assessment_mid: 'Base Prometteuse',
    assessment_low: 'En Développement',
    assessment_weak: 'Révision Structurelle Requise',
    dramatic_arc: 'Arc Dramatique',
    dramatic_arc_sub: 'Structure, points de bascule et momentum narratif',
    current_state: 'État Actuel',
    strengths: 'Points Forts',
    weaknesses: 'Faiblesses',
    recommendations: 'Recommandations',
    character_balance: 'Équilibre des Personnages',
    tension_map: 'Carte de Tension',
    tension_map_sub: 'Courbe de tension dramatique sur l\'ensemble du manuscrit',
    peak_tension: 'Moments de Tension Maximale',
    tension_valleys: 'Creux de Tension',
    pacing_issues: 'Problèmes de Rythme',
    voice_style: 'Voix et Style',
    voice_style_sub: 'Qualité prose, perspective narrative et dialogues',
    perspective: 'PERSPECTIVE NARRATIVE',
    dialogue: 'QUALITÉ DES DIALOGUES',
    prose_quality: 'Évaluation de la Prose',
    style_recs: 'Recommandations Stylistiques',
    theme_analysis: 'Analyse Thématique',
    theme_analysis_sub: 'Thèmes centraux, motifs et architecture symbolique',
    central_theme: 'THÈME CENTRAL',
    secondary_themes: 'Thèmes Secondaires',
    symbolic_elements: 'Éléments Symboliques',
    thematic_coherence: 'Cohérence Thématique',
    scene_breakdown: 'Découpage des Scènes',
    scene_breakdown_sub: 'Moments structuraux pivots dans les trois actes',
    opening: 'Analyse de l\'Ouverture',
    opening_sub: 'Force du crochet, rythme du premier chapitre et contrat avec le lecteur',
    hook_strength: 'Force du Crochet',
    hook_exceptional: 'Ouverture exceptionnelle',
    hook_effective: 'Crochet efficace',
    hook_moderate: 'Crochet modéré',
    hook_weak: 'Ouverture faible',
    hook_verdict: 'Verdict du Crochet',
    first_chapter: 'RYTHME DU PREMIER CHAPITRE',
    reader_contract: 'CONTRAT AVEC LE LECTEUR',
    comp_analysis: 'Analyse Comparative',
    comp_analysis_sub: 'Positionnement marché, titres comparables et audience',
    market_positioning: 'POSITIONNEMENT MARCHÉ',
    target_audience: 'AUDIENCE CIBLE',
    comp_titles: 'Titres Comparables',
    conventions_followed: 'Conventions du Genre Respectées',
    conventions_subverted: 'Conventions Subverties',
    key_improvements: 'Opportunités d\'Amélioration Clés',
    key_improvements_sub: 'Objectifs de développement priorisés',
    action_plan: 'Plan de Réécriture',
    action_plan_sub: 'Étapes concrètes pour élever ce manuscrit',
    immediate_priorities: 'Priorités Immédiates (Fort Impact)',
    priority_n: 'PRIORITÉ',
    expected_impact: 'Impact attendu',
    structural_rewrites: 'Réécritures Structurelles',
    line_edit: 'Domaines d\'Édition de Ligne',
    line_edit_sub: 'Objectifs d\'amélioration au niveau de la prose',
    scenes_strengthen: 'Scènes à Renforcer',
    chapter_scores: 'Scores par Chapitre',
    chapter_scores_sub: 'Évaluation individuelle de chaque chapitre détecté',
    chapter_n: 'Chapitre',
    perfect: 'PARFAIT',
    improvement_ideas: 'IDÉES D\'AMÉLIORATION',
    exec_summary: 'Résumé Exécutif',
    back_tagline: 'Analyse narrative par IA',
    back_url: 'filmlink.pigeonposse.com',
    protagonist: 'Protagoniste',
    antagonist: 'Antagoniste',
    supporting: 'Secondaire',
    by: 'par',
    pages: 'pp.',
    tension: 'tension',
    act: 'Acte',
    elevation: 'Comment Élever votre Œuvre',
    elevation_sub: 'Recommandations concrètes pour renforcer les points faibles',
    elevation_reco: 'Recommandation',
    prio_high: 'Priorité haute', prio_mid: 'Priorité moyenne', prio_low: 'Priorité basse',
    prof_assessment: 'Évaluation Professionnelle', prof_assessment_sub: 'Les dimensions critiques de l\'œuvre, évaluées en profondeur',
    pa_climax: 'Climax et résolution', pa_suspense: 'Suspense, anticipation et paiement', pa_motifs: 'Motifs récurrents et symboles',
    pa_time: 'Gestion du temps', pa_balance: 'Description vs action vs dialogue', pa_devices: 'Figures de style et procédés',
    pa_originality: 'Originalité', pa_coherence: 'Cohérence interne', pa_impact: 'Impact émotionnel et intellectuel',
    pa_value: 'Valeur artistique, littéraire et commerciale', pa_scores: 'Scores (0-100)', pa_commercial: 'Commercial',
    act_balance: 'Équilibre d\'intensité sur les trois actes',
    char_acts: 'Présence des personnages sur les trois actes',
    chapter_power: 'Niveau de puissance par chapitre',
    char_recs: 'Recommandations Personnages',
    char_profiles: 'Profils de Personnages',
    char_profiles_sub: 'Portrait approfondi de chaque figure centrale',
    pf_motivation: 'MOTIVATION',
    pf_arc: 'ARC',
    pf_relationships: 'RELATIONS',
    pf_assessment: 'ÉVALUATION',
    subplots: 'Intrigues Secondaires',
    subplots_sub: 'Fils narratifs parallèles et leur intégration',
    sp_involves: 'PERSONNAGES',
    sp_integration: 'INTÉGRATION',
    sp_payoff: 'RÉSOLUTION',
    sp_reco: 'RECOMMANDATION',
    settings: 'Lieux et Atmosphère',
    settings_sub: 'Lieux, univers et atmosphère du roman',
    st_atmosphere: 'ATMOSPHÈRE',
    st_function: 'FONCTION NARRATIVE',
    st_vividness: 'Netteté',
    rhythm: 'Rythme et Cadence',
    rhythm_sub: 'Accélération, pause et flux de lecture',
    rh_fast: 'Sections qui Accélèrent',
    rh_slow: 'Sections qui Ralentissent',
    rh_flow: 'FLUX ENTRE SCÈNES',
    rh_reco: 'Recommandations de Rythme',
    cinema_layer: 'Couche Cinématographique',
    cinema_layer_sub: 'Votre roman vu par l\'œil d\'un réalisateur',
    cl_top_scenes: 'Scènes les Plus Cinématographiques',
    cl_why: 'POURQUOI ÇA MARCHE À L\'ÉCRAN',
    cl_staging: 'MISE EN SCÈNE',
    cl_motifs: 'Motifs Visuels',
    cl_reco: 'Comment Rehausser les Scènes',
    poetry_layer: 'Couche Poétique',
    poetry_layer_sub: 'Le symbolisme et l\'intensité lyrique cachés dans votre prose',
    pl_fragments: 'Fragments Lumineux',
    pl_why: 'QUALITÉ POÉTIQUE',
    pl_symbolism: 'Symbolisme',
    pl_imagery: 'Images les Plus Fortes',
    pl_reco: 'Comment Amplifier la Poésie',
  },
};

function t(lang: string, key: string): string {
  return (T[lang] ?? T['en'])[key] ?? (T['en'][key] ?? key);
}


// ── Minimalist flowing helpers (no boxes, no charts, no overlaps) ─────────────

function pipeToFile(doc: PDFKit.PDFDocument, filePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const stream = createWriteStream(filePath);
    doc.pipe(stream);
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);
  });
}

/** Page-break if the block of height `needed` won't fit above the bottom margin. */
function ensure(doc: PDFKit.PDFDocument, y: number, needed = 60): number {
  if (y + needed > CONTENT_BOTTOM) { doc.addPage(); return MARGIN_TOP; }
  return y;
}

/** Thin divider sitting in whitespace (content flows past it → never overlaps). */
function divider(doc: PDFKit.PDFDocument, y: number): number {
  doc.rect(MARGIN, y, CW, 0.4).fill(RULE);
  return y + 1;
}

/** Tiny uppercase label. */
function label(doc: PDFKit.PDFDocument, text: string, y: number): number {
  y = ensure(doc, y, 24);
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
     .text(text.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1.3 });
  return doc.y + 5;
}

/** Justified body paragraph (measures full height, never overflows the page). */
function para(
  doc: PDFKit.PDFDocument, text: string, y: number,
  opts: { size?: number; color?: string; gap?: number } = {},
): number {
  if (!text) return y;
  const size = opts.size ?? 10.5;
  const gap  = opts.gap ?? 3;
  doc.fontSize(size).font('Helvetica');
  const h = doc.heightOfString(text, { width: CW, lineGap: gap });
  y = ensure(doc, y, h + 10);
  doc.fillColor(opts.color ?? DARK).text(text, MARGIN, y, { width: CW, align: 'justify', lineGap: gap });
  return doc.y + 10;
}

/** Uppercase label + justified paragraph. */
function labeledPara(doc: PDFKit.PDFDocument, lab: string, text: string, y: number): number {
  if (!text) return y;
  doc.fontSize(9.5).font('Helvetica');
  const h = doc.heightOfString(text, { width: CW, lineGap: 2.5 });
  y = ensure(doc, y, h + 20);
  doc.fontSize(6.5).font('Helvetica-Bold').fillColor(LIGHT)
     .text(lab.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1 });
  y = doc.y + 3;
  doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
     .text(text, MARGIN, y, { width: CW, align: 'justify', lineGap: 2.5 });
  return doc.y + 9;
}

/** One bullet item with a hanging indent. */
function bullet(doc: PDFKit.PDFDocument, text: string, y: number): number {
  if (!text) return y;
  doc.fontSize(9.5).font('Helvetica');
  const h = doc.heightOfString(text, { width: CW - 16, lineGap: 2.5 });
  y = ensure(doc, y, h + 8);
  doc.fillColor(GRAY).text('—', MARGIN, y, { width: 12 });
  doc.fillColor(DARK).text(text, MARGIN + 16, y, { width: CW - 16, align: 'justify', lineGap: 2.5 });
  return doc.y + 7;
}

/** A small label followed by bullet items. */
function bulletSection(doc: PDFKit.PDFDocument, lab: string, items: string[], y: number): number {
  if (!items || items.length === 0) return y;
  y = label(doc, lab, y);
  items.forEach(it => { y = bullet(doc, it, y); });
  return y + 7;
}

/** A subheading (character name, scene title, etc.). */
function heading(doc: PDFKit.PDFDocument, text: string, y: number, size = 13): number {
  if (!text) return y;
  doc.fontSize(size).font('Helvetica-Bold');
  const h = doc.heightOfString(text, { width: CW });
  y = ensure(doc, y, h + 64);   // reserve body space → no orphan heading at page bottom
  doc.fillColor(INK).text(text, MARGIN, y, { width: CW });
  return doc.y + 4;
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function generateAnalysisPdf(
  report: AnalysisReport,
  filename: string,
  outputDir: string,
  lang: string = 'en',
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  report = materialize(report);
  mkdirSync(outputDir, { recursive: true });

  const safeName   = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const outputPath = join(outputDir, `${safeName}-analysis.pdf`);

  const __dir        = dirname(new URL(import.meta.url).pathname);
  const logoFullPath = join(__dir, 'logo-full.png');
  const logoFullAlt  = assetPath('logo-full.png');
  const logoFull     = existsSync(logoFullPath) ? logoFullPath : logoFullAlt;

  const normalizedLang = ['es','en','fr','de','pt','it'].includes(lang) ? lang : 'en';
  const L = (k: string) => t(normalizedLang, k);

  const doc  = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const done = pipeToFile(doc, outputPath);

  function stamp() {
    doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
       .text(L('brand'), PW - MARGIN - 180, 30, { width: 180, align: 'right', characterSpacing: 0.8 });
  }

  /** Start a new section on a fresh page with a title + optional subtitle. */
  function section(title: string, subtitle?: string): number {
    doc.addPage();
    stamp();
    let yy = MARGIN_TOP;
    doc.fontSize(21).font('Helvetica-Bold').fillColor(INK).text(title, MARGIN, yy, { width: CW });
    yy = doc.y + 3;
    if (subtitle) {
      doc.fontSize(9.5).font('Helvetica').fillColor(GRAY).text(subtitle, MARGIN, yy, { width: CW });
      yy = doc.y;
    }
    yy += 10; yy = divider(doc, yy); yy += 16;
    return yy;
  }

  const assessment = report.overall_score >= 80 ? L('assessment_high')
    : report.overall_score >= 65 ? L('assessment_mid')
    : report.overall_score >= 50 ? L('assessment_low')
    : L('assessment_weak');
  const dateStr = new Date().toLocaleDateString(
    normalizedLang === 'es' ? 'es-ES' : normalizedLang === 'fr' ? 'fr-FR' : 'en-US',
    { year: 'numeric', month: 'long', day: 'numeric' },
  );

  // ── COVER ────────────────────────────────────────────────────────────────────
  doc.addPage();
  let y = MARGIN_TOP;
  if (existsSync(logoFull)) {
    try { doc.image(readFileSync(logoFull), MARGIN, y, { height: 26 }); } catch { /* skip */ }
  } else {
    doc.fontSize(13).font('Helvetica-Bold').fillColor(INK).text('filmlink.pigeonposse.com', MARGIN, y);
  }
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
     .text(L('report_type'), PW - MARGIN - 220, y + 6, { width: 220, align: 'right', characterSpacing: 1 });

  y += 84;
  doc.fontSize(30).font('Helvetica-Bold').fillColor(INK).text(L('report_title'), MARGIN, y, { width: CW });
  y = doc.y + 6;
  doc.fontSize(9.5).font('Helvetica').fillColor(GRAY).text(`${filename}  ·  ${dateStr}`, MARGIN, y, { width: CW });
  y = doc.y + 34;

  doc.fontSize(62).font('Helvetica-Bold').fillColor(INK).text(String(report.overall_score), MARGIN, y);
  const numW = doc.widthOfString(String(report.overall_score));
  const afterNum = doc.y;
  // "/100" sits inline to the right of the big number, near its baseline.
  doc.fontSize(13).font('Helvetica').fillColor(LIGHT).text('/ 100', MARGIN + numW + 10, afterNum - 26);
  // assessment label below, with clear separation.
  doc.fontSize(9).font('Helvetica').fillColor(GRAY)
     .text(assessment.toUpperCase(), MARGIN, afterNum + 8, { characterSpacing: 0.8 });
  y = afterNum + 34;
  y = divider(doc, y); y += 16;
  y = label(doc, L('exec_summary'), y);
  y = para(doc, report.summary, y);

  // ── DRAMATIC ARC ─────────────────────────────────────────────────────────────
  const da = report.dramatic_arc;
  y = section(L('dramatic_arc'), L('dramatic_arc_sub'));
  y = label(doc, L('current_state'), y);
  y = para(doc, da.current_state, y);
  y += 2;
  y = bulletSection(doc, L('strengths'), da.strengths ?? [], y);
  y = bulletSection(doc, L('weaknesses'), da.weaknesses ?? [], y);
  y = bulletSection(doc, L('recommendations'), da.recommended_improvements ?? [], y);

  // ── CHARACTER BALANCE (overview) ─────────────────────────────────────────────
  const cb = report.character_balance;
  y = section(
    L('character_balance'),
    `${cb.protagonists.length} ${L('protagonist').toLowerCase()} · ${cb.antagonists.length} ${L('antagonist').toLowerCase()} · ${cb.supporting.length} ${L('supporting').toLowerCase()} · ${L('score_label').toLowerCase()} ${cb.balance_score}/100`,
  );
  if (cb.protagonists?.length) y = bulletSection(doc, L('protagonist'), cb.protagonists.map(p => `${p.name} — ${p.arc}`), y);
  if (cb.antagonists?.length)  y = bulletSection(doc, L('antagonist'),  cb.antagonists.map(p => `${p.name} — ${p.motivation}`), y);
  if (cb.supporting?.length)   y = bulletSection(doc, L('supporting'),  cb.supporting.map(p => `${p.name} — ${p.function}`), y);
  y = bulletSection(doc, L('char_recs'), cb.recommendations ?? [], y);

  // ── CHARACTER PROFILES (deep) ────────────────────────────────────────────────
  if (report.character_profiles?.length) {
    y = section(L('char_profiles'), L('char_profiles_sub'));
    report.character_profiles.forEach((p, i) => {
      if (i > 0) { y = ensure(doc, y, 30); y = divider(doc, y); y += 12; }
      y = heading(doc, p.name, y, 14);
      if (p.role) {
        doc.fontSize(7.5).font('Helvetica').fillColor(LIGHT).text(p.role.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1 });
        y = doc.y + 6;
      }
      y = para(doc, p.description, y, { size: 10 });
      y = labeledPara(doc, L('pf_motivation'),    p.motivation,    y);
      y = labeledPara(doc, L('pf_arc'),           p.arc,           y);
      y = labeledPara(doc, L('pf_relationships'), p.relationships, y);
      y = labeledPara(doc, L('pf_assessment'),    p.assessment,    y);
      y += 4;
    });
  }

  // ── TENSION MAP (text only — no chart) ───────────────────────────────────────
  const tm = report.tension_map;
  y = section(L('tension_map'), L('tension_map_sub'));
  // Visual: tension / attention curve across the manuscript.
  const curve = (tm.tension_curve ?? []).map(p => p.tension).filter(v => typeof v === 'number');
  if (curve.length >= 2) {
    y = ensure(doc, y, 150);
    y = tensionAreaChart(doc, MARGIN, y, CW, 110, curve, {
      xStartLabel: L('pages') + ' ' + (tm.tension_curve[0]?.page ?? ''),
      xEndLabel:   L('pages') + ' ' + (tm.tension_curve[tm.tension_curve.length - 1]?.page ?? ''),
    });
    y += 6;
  }
  y = labeledPara(doc, L('peak_tension'),    (tm.peaks ?? []).map(p => `${L('pages')}${p}`).join('  ·  ') || '—', y);
  y = labeledPara(doc, L('tension_valleys'), (tm.valleys ?? []).map(p => `${L('pages')}${p}`).join('  ·  ') || '—', y);
  y = bulletSection(doc, L('pacing_issues'), tm.pacing_issues ?? [], y);

  // ── RHYTHM ───────────────────────────────────────────────────────────────────
  const rh = report.rhythm_analysis;
  if (rh) {
    y = section(L('rhythm'), L('rhythm_sub'));
    y = para(doc, rh.overall_assessment, y);
    y = bulletSection(doc, L('rh_fast'), rh.fast_sections ?? [], y);
    y = bulletSection(doc, L('rh_slow'), rh.slow_sections ?? [], y);
    y = labeledPara(doc, L('rh_flow'), rh.chapter_flow, y);
    y = bulletSection(doc, L('rh_reco'), rh.recommendations ?? [], y);
  }

  // ── VOICE & STYLE ────────────────────────────────────────────────────────────
  const vs = report.voice_and_style;
  if (vs) {
    y = section(L('voice_style'), L('voice_style_sub'));
    y = labeledPara(doc, L('perspective'), vs.narrative_perspective, y);
    y = labeledPara(doc, L('dialogue'),    vs.dialogue_quality,      y);
    y = label(doc, L('prose_quality'), y);
    y = para(doc, vs.prose_quality, y);
    y += 2;
    y = bulletSection(doc, L('strengths'),  vs.strengths ?? [],  y);
    y = bulletSection(doc, L('weaknesses'), vs.weaknesses ?? [], y);
    y = bulletSection(doc, L('style_recs'), vs.recommended_improvements ?? [], y);
  }

  // ── THEME ────────────────────────────────────────────────────────────────────
  const ta = report.theme_analysis;
  if (ta) {
    y = section(L('theme_analysis'), L('theme_analysis_sub'));
    y = label(doc, L('central_theme'), y);
    y = para(doc, ta.central_theme, y, { size: 12 });
    y += 2;
    y = bulletSection(doc, L('secondary_themes'), ta.secondary_themes ?? [], y);
    if (ta.symbolic_elements?.length) {
      y = label(doc, L('symbolic_elements'), y);
      ta.symbolic_elements.forEach(el => {
        y = heading(doc, el.symbol, y, 11);
        y = para(doc, el.meaning, y, { size: 9.5, color: GRAY, gap: 2 });
      });
      y += 2;
    }
    y = labeledPara(doc, L('thematic_coherence'), ta.thematic_coherence, y);
  }

  // ── SUBPLOTS ─────────────────────────────────────────────────────────────────
  if (report.subplots?.length) {
    y = section(L('subplots'), L('subplots_sub'));
    report.subplots.forEach((s, i) => {
      if (i > 0) { y = ensure(doc, y, 30); y = divider(doc, y); y += 12; }
      y = heading(doc, s.name, y, 12.5);
      y = para(doc, s.thread, y, { size: 10 });
      y = labeledPara(doc, L('sp_involves'),    s.characters,     y);
      y = labeledPara(doc, L('sp_integration'), s.integration,    y);
      y = labeledPara(doc, L('sp_payoff'),      s.payoff,         y);
      y = labeledPara(doc, L('sp_reco'),        s.recommendation, y);
      y += 4;
    });
  }

  // ── SETTINGS ─────────────────────────────────────────────────────────────────
  if (report.settings?.length) {
    y = section(L('settings'), L('settings_sub'));
    report.settings.forEach((s, i) => {
      if (i > 0) { y = ensure(doc, y, 30); y = divider(doc, y); y += 12; }
      y = heading(doc, s.name, y, 12.5);
      doc.fontSize(7.5).font('Helvetica').fillColor(LIGHT)
         .text(`${L('st_vividness').toUpperCase()} ${Math.round(s.vividness ?? 0)}/100`, MARGIN, y, { characterSpacing: 0.8 });
      y = doc.y + 5;
      y = para(doc, s.description, y, { size: 10 });
      y = labeledPara(doc, L('st_atmosphere'), s.atmosphere,         y);
      y = labeledPara(doc, L('st_function'),   s.narrative_function, y);
      y += 4;
    });
  }

  // ── SCENE BREAKDOWN ──────────────────────────────────────────────────────────
  const sb = report.scene_breakdown;
  if (sb?.pivotal_scenes?.length) {
    y = section(L('scene_breakdown'), L('scene_breakdown_sub'));

    // Visual 1: plot intensity & balance across the three acts.
    const actAgg = [0, 1, 2].map(ai => {
      const scenes = sb.pivotal_scenes.filter(sc => actIndex(sc.act) === ai);
      const intensity = scenes.length ? scenes.reduce((s, sc) => s + (sc.tension ?? 0), 0) / scenes.length : 0;
      return { label: `${L('act')} ${['I', 'II', 'III'][ai]}`, intensity, count: scenes.length };
    });
    if (actAgg.some(a => a.count > 0)) {
      y = ensure(doc, y, 180);
      y = label(doc, L('act_balance'), y);
      y = actBalanceChart(doc, MARGIN, y, CW, 110, actAgg);
      y += 6;
    }

    // Visual 2: characters' presence/weight across the three acts (dot grid).
    const names = [
      ...(report.character_balance?.protagonists ?? []).map(p => p.name),
      ...(report.character_balance?.antagonists ?? []).map(p => p.name),
    ].filter(Boolean).slice(0, 7);
    if (names.length) {
      const matrix = names.map(name => [0, 1, 2].map(ai => {
        const scenes = sb.pivotal_scenes.filter(sc => actIndex(sc.act) === ai);
        if (!scenes.length) return 0;
        const hits = scenes.filter(sc => `${sc.title} ${sc.description}`.toLowerCase().includes(name.toLowerCase())).length;
        return hits / scenes.length;
      }));
      if (matrix.some(row => row.some(v => v > 0))) {
        y = ensure(doc, y, names.length * 20 + 50);
        y = label(doc, L('char_acts'), y);
        y = characterActMatrix(doc, MARGIN, y, CW, names, ['I', 'II', 'III'], matrix);
        y += 8;
      }
    }

    sb.pivotal_scenes.forEach((sc, i) => {
      if (i > 0) { y = ensure(doc, y, 30); y = divider(doc, y); y += 12; }
      y = heading(doc, sc.title, y, 12);
      doc.fontSize(7.5).font('Helvetica').fillColor(LIGHT)
         .text(`${sc.act} · ${L('pages')} ${sc.page_range} · ${L('tension')} ${sc.tension}`.toUpperCase(), MARGIN, y, { characterSpacing: 0.6 });
      y = doc.y + 5;
      y = para(doc, sc.description, y, { size: 10 });
      if (sc.narrative_purpose) y = para(doc, sc.narrative_purpose, y, { size: 9, color: GRAY, gap: 2 });
      y += 2;
    });
  }

  // ── OPENING ──────────────────────────────────────────────────────────────────
  const oa = report.opening_assessment;
  if (oa) {
    y = section(L('opening'), L('opening_sub'));
    const hk = oa.hook_strength;
    const verdict = hk >= 80 ? L('hook_exceptional') : hk >= 65 ? L('hook_effective') : hk >= 50 ? L('hook_moderate') : L('hook_weak');
    y = label(doc, L('hook_strength'), y);
    doc.fontSize(15).font('Helvetica-Bold').fillColor(INK).text(`${hk}/100`, MARGIN, y);
    doc.fontSize(9.5).font('Helvetica').fillColor(GRAY).text(`  ${verdict}`, MARGIN + 64, doc.y - 14);
    y = doc.y + 10;
    y = labeledPara(doc, L('hook_verdict'),    oa.hook_verdict,        y);
    y = labeledPara(doc, L('first_chapter'),   oa.first_chapter_pacing, y);
    y = labeledPara(doc, L('reader_contract'), oa.reader_contract,     y);
  }

  // ── COMPARATIVE ──────────────────────────────────────────────────────────────
  const ca = report.comparative_analysis;
  if (ca) {
    y = section(L('comp_analysis'), L('comp_analysis_sub'));
    y = labeledPara(doc, L('market_positioning'), ca.market_positioning, y);
    y = labeledPara(doc, L('target_audience'),    ca.target_audience,    y);
    if (ca.comp_titles?.length) {
      y = label(doc, L('comp_titles'), y);
      ca.comp_titles.forEach(c => {
        y = ensure(doc, y, 44);
        doc.fontSize(10.5).font('Helvetica-Bold').fillColor(INK).text(c.title, MARGIN, y, { width: CW });
        y = doc.y + 1;
        doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text(`${L('by')} ${c.author}`, MARGIN, y, { width: CW });
        y = doc.y + 2;
        y = para(doc, c.similarity, y, { size: 9, color: GRAY, gap: 2 });
      });
      y += 2;
    }
    y = bulletSection(doc, L('conventions_followed'),  ca.genre_conventions_followed ?? [],  y);
    y = bulletSection(doc, L('conventions_subverted'), ca.genre_conventions_subverted ?? [], y);
  }

  // ── KEY IMPROVEMENTS ─────────────────────────────────────────────────────────
  y = section(L('key_improvements'), L('key_improvements_sub'));
  (report.key_improvement_opportunities ?? []).forEach((opp, i) => {
    doc.fontSize(10).font('Helvetica');
    const h = doc.heightOfString(opp, { width: CW - 22, lineGap: 2.5 });
    y = ensure(doc, y, h + 9);
    doc.fontSize(10.5).font('Helvetica-Bold').fillColor(INK).text(`${i + 1}.`, MARGIN, y, { width: 20 });
    doc.fontSize(10).font('Helvetica').fillColor(DARK).text(opp, MARGIN + 22, y, { width: CW - 22, align: 'justify', lineGap: 2.5 });
    y = doc.y + 9;
  });

  // ── ACTION PLAN ──────────────────────────────────────────────────────────────
  const rap = report.rewrite_action_plan;
  if (rap) {
    y = section(L('action_plan'), L('action_plan_sub'));
    y = label(doc, L('immediate_priorities'), y);
    rap.immediate_priorities.forEach((pr, i) => {
      doc.fontSize(10.5).font('Helvetica-Bold');
      const h = doc.heightOfString(pr.action, { width: CW }) + 30;
      y = ensure(doc, y, h);
      doc.fontSize(6.5).font('Helvetica-Bold').fillColor(LIGHT).text(`${L('priority_n')} ${i + 1}`, MARGIN, y, { characterSpacing: 0.8 });
      y = doc.y + 3;
      doc.fontSize(10.5).font('Helvetica-Bold').fillColor(INK).text(pr.action, MARGIN, y, { width: CW });
      y = doc.y + 2;
      doc.fontSize(8.5).font('Helvetica-Oblique').fillColor(GRAY).text(`${L('expected_impact')}: ${pr.expected_impact}`, MARGIN, y, { width: CW, lineGap: 1.5 });
      y = doc.y + 9;
    });
    y += 2;
    y = bulletSection(doc, L('structural_rewrites'), rap.structural_rewrites ?? [], y);
    y = bulletSection(doc, L('line_edit'),           rap.line_edit_focus_areas ?? [], y);
    y = bulletSection(doc, L('scenes_strengthen'),   rap.scenes_to_strengthen ?? [], y);
  }

  // ── CHAPTER SCORES ───────────────────────────────────────────────────────────
  if (report.chapter_scores?.length) {
    y = section(L('chapter_scores'), L('chapter_scores_sub'));
    // Visual: power level per chapter (bars).
    const chBars = report.chapter_scores.map((ch, i) => ({
      label: `${i + 1}`,
      value: typeof ch.score === 'number' ? ch.score : 0,
    }));
    if (chBars.some(b => b.value > 0)) {
      y = ensure(doc, y, 150);
      y = label(doc, L('chapter_power'), y);
      y = chapterBarChart(doc, MARGIN, y, CW, 110, chBars, { yMax: 100 });
      y += 8;
    }
    report.chapter_scores.forEach((ch, i) => {
      if (i > 0) { y = ensure(doc, y, 30); y = divider(doc, y); y += 12; }
      const lbl = (ch.chapter ?? '').trim();
      const labelled = /^(cap[ií]tulo|cap[ií]tol|chapter|chapitre|kapitel|cap\.|pr[óo]logo|ep[íi]logo|prologue|epilogue)\b/i.test(lbl);
      const title = labelled ? lbl : `${L('chapter_n')} ${i + 1}: ${lbl}`;
      y = heading(doc, title, y, 12);
      doc.fontSize(7.5).font('Helvetica').fillColor(LIGHT)
         .text(`${L('score_label')} ${ch.score}/100`, MARGIN, y, { characterSpacing: 0.8 });
      y = doc.y + 5;
      y = para(doc, ch.verdict, y, { size: 10 });
      if (ch.improvement_idea) y = labeledPara(doc, L('improvement_ideas'), ch.improvement_idea, y);
      y += 2;
    });
  }

  // ── ELEVATION PLAN (how to strengthen the weak points) ───────────────────────
  const ep = report.elevation_plan;
  if (ep?.points?.length) {
    y = section(L('elevation'), L('elevation_sub'));
    if (ep.summary) { y = para(doc, ep.summary, y); y += 4; }
    const PRIO: Record<string, string> = { alta: L('prio_high'), media: L('prio_mid'), baja: L('prio_low') };
    ep.points.forEach((pt, i) => {
      if (i > 0) { y = ensure(doc, y, 30); y = divider(doc, y); y += 12; }
      y = ensure(doc, y, 60);
      doc.fontSize(11.5).font('Helvetica-Bold').fillColor(INK).text(pt.location, MARGIN, y, { width: CW });
      y = doc.y + 1;
      const prio = (PRIO[pt.priority] ?? pt.priority ?? '').toUpperCase();
      const tag = [prio, pt.technique].filter(Boolean).join(' · ');
      if (tag) { doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text(tag.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 0.8 }); y = doc.y + 5; }
      if (pt.issue) y = para(doc, pt.issue, y, { size: 9.5, color: GRAY, gap: 2 });
      y = labeledPara(doc, L('elevation_reco'), pt.recommendation, y);
      y += 2;
    });
  }

  // ── PROFESSIONAL ASSESSMENT (climax, motifs, time, devices, value…) ──────────
  const pa = report.professional_assessment;
  if (pa) {
    y = section(L('prof_assessment'), L('prof_assessment_sub'));
    const rows: [string, string | undefined][] = [
      [L('pa_climax'),     pa.climax_resolution],
      [L('pa_suspense'),   pa.suspense_payoff],
      [L('pa_motifs'),     pa.recurring_motifs],
      [L('pa_time'),       pa.time_handling],
      [L('pa_balance'),    pa.prose_balance],
      [L('pa_devices'),    pa.literary_devices],
      [L('pa_originality'),pa.originality],
      [L('pa_coherence'),  pa.internal_coherence],
      [L('pa_impact'),     pa.impact],
      [L('pa_value'),      pa.value],
    ];
    for (const [lab, val] of rows) if (val) y = labeledPara(doc, lab, val, y);
    if (pa.scores) {
      y = ensure(doc, y, 150);
      y = label(doc, L('pa_scores'), y);
      y = chapterBarChart(doc, MARGIN, y, CW, 110, [
        { label: L('pa_originality'), value: pa.scores.originality ?? 0 },
        { label: L('pa_coherence'),   value: pa.scores.coherence   ?? 0 },
        { label: L('pa_impact'),      value: pa.scores.impact      ?? 0 },
        { label: L('pa_commercial'),  value: pa.scores.commercial  ?? 0 },
      ], { yMax: 100 });
      y += 8;
    }
  }

  // ── CRAFT AUDIT (premise, genre, beats, protagonist, ending, prose) ──────────
  const cd = report.craft_diagnostic;
  if (cd?.premise_test) {
    y = section(L('craft'), L('craft_sub'));
    const pt = cd.premise_test;
    y = labeledPara(doc, L('cr_theme'),   pt.theme,   y);
    y = labeledPara(doc, L('cr_premise'), pt.premise, y);
    y = labeledPara(doc, L('cr_logline'), pt.logline, y);
    y = para(doc, pt.verdict, y, { size: 10 });
    y = labeledPara(doc, L('cr_logline_new'), pt.rewritten_logline, y);

    // Scores
    if (cd.scores) {
      y = ensure(doc, y, 150);
      y = label(doc, L('cr_scores'), y);
      y = chapterBarChart(doc, MARGIN, y, CW, 110, [
        { label: L('cr_premise_s'),   value: cd.scores.premise   ?? 0 },
        { label: L('cr_structure_s'), value: cd.scores.structure ?? 0 },
        { label: L('cr_character_s'), value: cd.scores.character ?? 0 },
        { label: L('cr_ending_s'),    value: cd.scores.ending    ?? 0 },
        { label: L('cr_prose_s'),     value: cd.scores.prose     ?? 0 },
      ], { yMax: 100 });
      y += 8;
    }

    // Genre
    if (cd.genre) {
      y = divider(doc, ensure(doc, y, 40)); y += 12;
      const sg = SNYDER_GENRES.find(g => g.id === cd.genre.snyder_genre);
      const gname = [cd.genre.primary, sg ? (normalizedLang === 'es' ? sg.es : sg.en) : ''].filter(Boolean).join('  ·  ');
      y = heading(doc, `${L('cr_genre')}: ${gname}`, y, 12);
      (cd.genre.ingredients ?? []).forEach(ing => {
        y = bullet(doc, `${ing.name} — ${ing.present ? L('cr_found') : L('cr_missing')}. ${ing.note ?? ''}`, y);
      });
      y = labeledPara(doc, L('cr_conventions'), cd.genre.conventions, y);
    }

    // Act proportions
    if (cd.act_proportions) {
      const ap = cd.act_proportions;
      y = divider(doc, ensure(doc, y, 60)); y += 12;
      y = heading(doc, L('cr_acts'), y, 12);
      y = chapterBarChart(doc, MARGIN, y, CW, 90, [
        { label: `${L('act')} I`,   value: ap.act1_pct ?? 0 },
        { label: `${L('act')} II`,  value: ap.act2_pct ?? 0 },
        { label: `${L('act')} III`, value: ap.act3_pct ?? 0 },
      ], { yMax: 100 });
      y += 6;
      y = para(doc, ap.verdict, y, { size: 10 });
    }

    // Beat map
    if (cd.beats?.length) {
      y = divider(doc, ensure(doc, y, 60)); y += 12;
      y = heading(doc, L('cr_beats'), y, 12);
      cd.beats.forEach(b => {
        const def = SNYDER_BEATS.find(x => x.id === b.id);
        if (!def) return;
        const name = normalizedLang === 'es' ? def.es : def.en;
        const pos = b.found && b.at_pct >= 0
          ? `${L('cr_actual')} ${Math.round(b.at_pct)}% · ${L('cr_expected')} ${Math.round(def.at * 100)}%`
          : `${L('cr_missing')} · ${L('cr_expected')} ${Math.round(def.at * 100)}%`;
        y = ensure(doc, y, 48);
        doc.fontSize(10.5).font('Helvetica-Bold').fillColor(INK).text(name, MARGIN, y, { width: CW });
        y = doc.y + 1;
        doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text(pos.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 0.8 });
        y = doc.y + 3;
        y = para(doc, [b.evidence, b.verdict].filter(Boolean).join(' — '), y, { size: 9.5, gap: 2 });
      });
    }

    // Protagonist
    if (cd.protagonist) {
      const pr = cd.protagonist;
      y = divider(doc, ensure(doc, y, 60)); y += 12;
      y = heading(doc, L('cr_protagonist'), y, 12);
      y = labeledPara(doc, L('cr_wants'),   pr.wants,  y);
      y = labeledPara(doc, L('cr_needs'),   pr.needs,  y);
      y = labeledPara(doc, L('cr_stakes'),  pr.stakes, y);
      y = labeledPara(doc, L('cr_flaw'),    pr.flaw,   y);
      y = labeledPara(doc, L('cr_sabotage'), pr.self_sabotage, y);
      y = labeledPara(doc, L('cr_moral'),   pr.moral_conflict, y);
      y = labeledPara(doc, L('cr_agency'),  pr.agency, y);
      y = para(doc, pr.verdict, y, { size: 10 });
    }

    // Ending
    if (cd.ending) {
      const MODE: Record<string, string> = {
        rushed: L('cr_m_rushed'), disconnected: L('cr_m_disconnected'), abrupt: L('cr_m_abrupt'), deus_ex_machina: L('cr_m_deus'),
      };
      y = divider(doc, ensure(doc, y, 60)); y += 12;
      y = heading(doc, L('cr_ending'), y, 12);
      (cd.ending.failure_modes ?? []).forEach(m => {
        y = bullet(doc, `${MODE[m.mode] ?? m.mode} — ${m.present ? L('cr_found') : '✓'}. ${m.note ?? ''}`, y);
      });
      y = para(doc, cd.ending.verdict, y, { size: 10 });
      y = bulletSection(doc, L('cr_alt_endings'), cd.ending.alternatives ?? [], y);
    }

    // Prose
    if (cd.prose_discipline) {
      const pd = cd.prose_discipline;
      y = divider(doc, ensure(doc, y, 60)); y += 12;
      y = heading(doc, L('cr_prose'), y, 12);
      y = labeledPara(doc, L('cr_passive'),   pd.passive_voice, y);
      y = labeledPara(doc, L('cr_adverbs'),   pd.adverbs, y);
      y = labeledPara(doc, L('cr_cliches'),   pd['clichés'], y);
      y = labeledPara(doc, L('cr_first_par'), pd.first_paragraph, y);
      const mp = cd.measured_prose;
      if (mp) {
        const parts = [
          `${mp.words.toLocaleString()} ${L('cr_m_words')}`,
          `${mp.avgSentenceWords} ${L('cr_m_sentence')}`,
          `${mp.longSentencePct}% ${L('cr_m_long')}`,
          `${mp.dialoguePct}% ${L('cr_m_dialogue')}`,
          `${mp.passivePer1000} ${L('cr_m_passive')}`,
          `${mp.adverbPer1000} ${L('cr_m_adverbs')}`,
          `${mp.lexicalDiversityPct}% ${L('cr_m_diversity')}`,
        ];
        y = labeledPara(doc, L('cr_measured'), parts.join('  ·  '), y);
        if (mp.overusedWords?.length) y = labeledPara(doc, L('cr_m_overused'), mp.overusedWords.map(o => `${o.word} (${o.count})`).join('  ·  '), y);
      }
      y = para(doc, pd.verdict, y, { size: 10 });
    }

    // Top actions
    if (cd.top_actions?.length) {
      y = divider(doc, ensure(doc, y, 60)); y += 12;
      y = heading(doc, L('cr_actions'), y, 12);
      cd.top_actions.forEach((a, i) => {
        y = bullet(doc, `${i + 1}. ${a.action} — ${a.why}`, y);
      });
    }
  }

  // ── CINEMATIC LAYER (cross-lens) ─────────────────────────────────────────────
  const clayer = report.cinema_layer;
  if (clayer) {
    y = section(L('cinema_layer'), L('cinema_layer_sub'));
    y = para(doc, clayer.overview, y);
    if (clayer.top_scenes?.length) {
      y = label(doc, L('cl_top_scenes'), y);
      clayer.top_scenes.forEach((s, i) => {
        if (i > 0) { y = ensure(doc, y, 24); y += 4; }
        y = heading(doc, s.title, y, 11.5);
        doc.fontSize(7.5).font('Helvetica').fillColor(LIGHT)
           .text(`${L('pages')} ${s.page_range} · ${L('tension')} ${s.tension}`.toUpperCase(), MARGIN, y, { characterSpacing: 0.6 });
        y = doc.y + 5;
        y = labeledPara(doc, L('cl_why'),     s.why_cinematic, y);
        y = labeledPara(doc, L('cl_staging'), s.staging,       y);
        y += 2;
      });
    }
    y = bulletSection(doc, L('cl_motifs'), clayer.visual_motifs ?? [], y);
    y = bulletSection(doc, L('cl_reco'),   clayer.recommendations ?? [], y);
  }

  // ── BACK COVER ───────────────────────────────────────────────────────────────
  doc.addPage();
  const cy = PH / 2;
  if (existsSync(logoFull)) {
    const lw = 150;
    try { doc.image(readFileSync(logoFull), (PW - lw) / 2, cy - 20, { width: lw }); } catch { /* skip */ }
  } else {
    doc.fontSize(18).font('Helvetica-Bold').fillColor(INK).text('filmlink.pigeonposse.com', MARGIN, cy - 12, { width: CW, align: 'center' });
  }
  doc.fontSize(9.5).font('Helvetica').fillColor(GRAY).text(L('back_tagline'), MARGIN, cy + 30, { width: CW, align: 'center' });
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text(L('back_url'), MARGIN, cy + 46, { width: CW, align: 'center' });

  doc.end();
  await done;
  return outputPath;
}
