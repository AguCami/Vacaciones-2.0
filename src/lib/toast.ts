type Listener = (text: string) => void;
let listener: Listener = () => {};

export const onToast = (l: Listener) => {
  listener = l;
  return () => { listener = () => {}; };
};
export const toast = (text: string) => listener(text);

/**
 * Guarda sin esperar la respuesta: Firestore aplica el cambio en pantalla al instante y,
 * sin señal, la promesa recién termina cuando vuelve la conexión.
 */
export function save(write: Promise<unknown>, message = "No se pudo guardar el cambio. Probá de nuevo.") {
  write.catch((error) => {
    console.error(error);
    toast(message);
  });
}
