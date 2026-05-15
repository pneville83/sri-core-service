/**
 * Genera la clave de acceso de 49 dígitos requerida por el SRI
 */
const generarClaveAcceso = (config) => {
    try {
        const { fecha, tipoDoc, ruc, ambiente, serie, secuencial, codigoNumerico, emision } = config;
        
        // 1. Limpiar y formatear campos para asegurar longitudes fijas
        const f = fecha.replace(/\//g, "");                             // 8 dígitos (DDMMAAAA)
        const t = tipoDoc.toString().padStart(2, '0');                  // 2 dígitos
        const r = ruc.toString().padStart(13, '0');                    // 13 dígitos
        const a = ambiente.toString().padStart(1, '0');                 // 1 dígito
        const s = serie.toString().replace("-", "").padStart(6, '0');   // 6 dígitos (Estab + PtoEmi)
        const sec = secuencial.toString().padStart(9, '0');             // 9 dígitos
        const cn = codigoNumerico.toString().padStart(8, '0');          // 8 dígitos
        const e = emision.toString().padStart(1, '0');                  // 1 dígito (Normalmente '1')

        // 2. Concatenar los 48 dígitos base
        let clave = f + t + r + a + s + sec + cn + e;

        if (clave.length !== 48) {
            throw new Error(`La base de la clave debe tener 48 dígitos, tiene ${clave.length}: ${clave}`);
        }

        // 3. Algoritmo Módulo 11 para el dígito verificador
        let suma = 0;
        let factor = 2;
        for (let i = clave.length - 1; i >= 0; i--) {
            suma += parseInt(clave.charAt(i)) * factor;
            factor = factor === 7 ? 2 : factor + 1;
        }
        
        let verificador = 11 - (suma % 11);
        if (verificador === 11) verificador = 0;
        if (verificador === 10) verificador = 1;

        const claveFinal = clave + verificador.toString();
        
        return claveFinal;
    } catch (error) {
        throw new Error("Error generando clave de acceso: " + error.message);
    }
};

module.exports = { generarClaveAcceso };