/**
 * Sample ("Exemplu") data a new teacher can load so the app does not look empty.
 * Every sample student and course carries this tag at the start of its notes / description,
 * which is how "Șterge exemplele" finds them again. No extra column is needed.
 */
export const SAMPLE_TAG = "[Exemplu]";

export const isSample = (text: string | null | undefined) => !!text && text.startsWith(SAMPLE_TAG);

export function hasSampleData(ws: { students: Array<{ notes: string | null }>; courses: Array<{ description: string | null }> }) {
  return ws.students.some(s => isSample(s.notes)) || ws.courses.some(c => isSample(c.description));
}
