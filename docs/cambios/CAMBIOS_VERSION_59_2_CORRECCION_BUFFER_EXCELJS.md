# V59.2 - Compatibilidad Buffer / ExcelJS

- Corrige la incompatibilidad de tipos entre `Buffer<ArrayBuffer>` de Node y el tipo `Buffer` declarado por ExcelJS al leer los archivos del mayor y del auxiliar.
- Aplica una conversión de tipo explícita hacia el parámetro aceptado por `xlsx.load`, sin transformar los bytes ni cambiar el contenido del archivo.
- No cambia la lógica de lectura, cálculo, clasificación ni generación de cargadores.
- Mantiene la corrección V59.1 para `Row.values`.

Validación: inspección de ambos puntos de carga y sintaxis del archivo. El build completo de Next.js debe confirmarse en Vercel.
