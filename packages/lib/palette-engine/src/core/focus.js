/**
 * focus.js — el enfoque de una viñeta, con su nombre de rodaje: qué queda nítido y qué cae en desenfoque.
 */
export const FOCUS = [
  { id: 'deep', es: ['Foco profundo', 'Todo nítido, del primer término al fondo.'], en: ['Deep focus', 'Everything sharp, from foreground to background.'] },
  { id: 'background', es: ['Poca profundidad de campo', 'El fondo cae en bokeh; los personajes del mismo término siguen nítidos.'], en: ['Shallow depth of field', 'The background falls into bokeh; characters on the same plane stay sharp.'] },
  { id: 'selective', es: ['Foco selectivo', 'Fondo, escorzos y personajes próximos desenfocados; el atrezo junto al protagonista sigue nítido.'], en: ['Selective focus', 'Background, over-the-shoulder figures and nearby characters blurred; props beside the subject stay sharp.'] },
  { id: 'isolate', es: ['Aislamiento del sujeto', 'Solo la persona del plano queda a foco; todo lo demás, desenfocado.'], en: ['Subject isolation', 'Only the person in the shot is in focus; everything else is blurred.'] },
];

/** El modo de una cámara. (Los proyectos con el desenfoque antiguo equivalen a poca profundidad de campo.) */
export const focusOf = (camera) => FOCUS.find((f) => f.id === (camera.blur === true ? 'background' : camera.blur)) ?? FOCUS[0];
export const focusName = (camera, lang) => focusOf(camera)[lang === 'en' ? 'en' : 'es'][0];
