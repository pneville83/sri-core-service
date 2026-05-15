const fs = require('fs');
const forge = require('node-forge');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');
const { Crypto } = require('@peculiar/webcrypto');
const xadesjs = require('xadesjs');

global.DOMParser = DOMParser;
global.XMLSerializer = XMLSerializer;

const crypto = new Crypto();
xadesjs.Application.setEngine("OpenSSL", crypto);

async function firmarXml(xmlString, p12Path, password) {
    try {
        // 1. CARGAR P12
        const p12Buffer = Buffer.isBuffer(p12Path) ? p12Path : fs.readFileSync(p12Path);
        const p12Der = forge.util.createBuffer(
            Array.from(p12Buffer).map(b => String.fromCharCode(b)).join('')
        );
        const p12Asn1 = forge.asn1.fromDer(p12Der);
        const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, password);

        const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag];
        const keyBags =
            p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ||
            p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag];

        if (!certBags || certBags.length === 0) throw new Error('No se encontro certificado en el P12');
        if (!keyBags  || keyBags.length  === 0) throw new Error('No se encontro clave privada en el P12');

        const certForge       = certBags[0].cert;
        const privateKeyForge = keyBags[0].key;

        // Base64 del certificado sin ningun whitespace
        const certDer    = forge.asn1.toDer(forge.pki.certificateToAsn1(certForge)).getBytes();
        const certBase64 = Buffer.from(certDer, 'binary').toString('base64').replace(/[\r\n\t\s]/g, '');

        // 2. PREPARAR CLAVE PRIVADA
        const rsaPrivateKey   = forge.pki.privateKeyToAsn1(privateKeyForge);
        const privateKeyInfo  = forge.pki.wrapRsaPrivateKey(rsaPrivateKey);
        const privateKeyUint8 = new Uint8Array(
            forge.asn1.toDer(privateKeyInfo).getBytes().split('').map(c => c.charCodeAt(0))
        );

        const cryptoKey = await crypto.subtle.importKey(
            'pkcs8', privateKeyUint8,
            { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
            false, ['sign']
        );

        // 3. PARSEAR XML LIMPIO
        const cleanXml = xmlString.trim().replace(/^<\?xml.*?\?>\s*/i, '').replace(/>\s+</g, '><');
        const xmlDoc   = new DOMParser().parseFromString(cleanXml, 'text/xml');
        xmlDoc.documentElement.setAttribute('id', 'comprobante');

        // 4. FIRMA XAdES-BES
        const signedXml     = new xadesjs.SignedXml();
        const certificateId = 'Certificate' + Date.now();

        await signedXml.Sign(
            { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
            cryptoKey,
            xmlDoc,
            {
                references: [{
                    hash: 'SHA-256',
                    uri: '#comprobante',
                    transforms: ['enveloped', 'c14n']
                }],
                signingCertificate: certBase64,
                xades: {
                    signingTime: { value: new Date() },
                    signingCertificate: {
                        certs: [{ base64: certBase64, digest: { hash: 'SHA-256' } }]
                    }
                }
            }
        );

        // 5. POST-PROCESAMIENTO
        const signatureNode = signedXml.XmlSignature.GetXml();
        const dsNS = 'http://www.w3.org/2000/09/xmldsig#';

        // NO tocar xmlns:ds — xadesjs ya lo agrega, duplicarlo rompe el parser Java del SRI

        // Construir KeyInfo limpio: solo X509Certificate, sin KeyValue ni RSAKeyValue
        const keyInfo  = xmlDoc.createElementNS(dsNS, 'ds:KeyInfo');
        keyInfo.setAttribute('Id', certificateId);
        const x509Data = xmlDoc.createElementNS(dsNS, 'ds:X509Data');
        const x509Cert = xmlDoc.createElementNS(dsNS, 'ds:X509Certificate');
        x509Cert.appendChild(xmlDoc.createTextNode(certBase64));
        x509Data.appendChild(x509Cert);
        keyInfo.appendChild(x509Data);

        // Reemplazar el KeyInfo existente en su posicion original
        // para respetar el orden: SignedInfo > SignatureValue > KeyInfo > Object
        const oldKeyInfo = signatureNode.getElementsByTagNameNS(dsNS, 'KeyInfo')[0];
        if (oldKeyInfo) {
            // replaceChild mantiene la posicion original — correcto
            signatureNode.replaceChild(keyInfo, oldKeyInfo);
        } else {
            // Si xadesjs no creo KeyInfo, insertarlo antes del primer ds:Object
            const objectNode = signatureNode.getElementsByTagNameNS(dsNS, 'Object')[0];
            if (objectNode) {
                signatureNode.insertBefore(keyInfo, objectNode);
            } else {
                signatureNode.appendChild(keyInfo);
            }
        }

        // Atributo Type en Reference de SignedProperties (requerido Guia Tecnica SRI pag 110)
        const references = signatureNode.getElementsByTagNameNS(dsNS, 'Reference');
        for (let i = 0; i < references.length; i++) {
            const uri = references[i].getAttribute('URI') || '';
            if (uri.includes('SignedProperties')) {
                references[i].setAttribute('Type', 'http://uri.etsi.org/01903#SignedProperties');
            }
        }

        // 6. ADJUNTAR FIRMA AL DOCUMENTO Y SERIALIZAR
        xmlDoc.documentElement.appendChild(signatureNode);

        const signedXmlString = new XMLSerializer().serializeToString(xmlDoc);
        const finalResult = '<?xml version="1.0" encoding="UTF-8"?>' + signedXmlString.replace(/\r/g, '');

        return finalResult;

    } catch (error) {
        console.error('Error en firma tecnica:', error);
        throw new Error('Falla en motor de firma: ' + error.message);
    }
}

module.exports = { firmarXml };
