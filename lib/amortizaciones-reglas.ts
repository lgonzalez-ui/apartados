// Decisiones de Contabilidad, revisión noviembre 2026. Sin montos ni datos de proveedores.
export type ReglaAmort={id:string;nombre:string;tipo:string;cuenta:string;cc:string;contrapartida:string;meses:number;activo:boolean;nomina:string;nits:string[];terminos:string[];recurrente:boolean;febecaModo?: "historico"|"motor"|"mercadeo"; febecaOrigen?:string; febecaCampos?:string[]; febecaBase?:{cuenta:string;cc:string;contrapartida:string}; documentos:Record<string,{inicio:string;meses:number;revision:string}>};
export const REGLAS_AMORT:Record<string,ReglaAmort[]> = {
  "BEVAL": [
    {
      "id": "nomina_212091006",
      "nombre": "Nómina · otras remuneraciones",
      "tipo": "NOMINA",
      "cuenta": "2.1.2.09.1.006",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "2.1.2.09.1.006",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4444454|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4444807|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4445363|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_713221003",
      "nombre": "Gasto · otras comisiones",
      "tipo": "GASTO",
      "cuenta": "7.1.3.22.1.003",
      "cc": "",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "7.1.3.22.1.003",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4444454|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4444807|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4445363|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4445611|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_212091014",
      "nombre": "Nómina · alimentación",
      "tipo": "BENEFICIO ALIMENTACION",
      "cuenta": "2.1.2.09.1.014",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "2.1.2.09.1.014",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4445519|J003274445|CTA:2.1.2.09.1.014": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_713221002",
      "nombre": "Gasto · comisión de alimentación",
      "tipo": "GASTO",
      "cuenta": "7.1.3.22.1.002",
      "cc": "",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "7.1.3.22.1.002",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4445519|J003274445|CTA:7.1.3.22.1.002": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_212091020",
      "nombre": "Nómina · BEE",
      "tipo": "BEE (BONIFICACION ESPECIAL)",
      "cuenta": "2.1.2.09.1.020",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "2.1.2.09.1.020",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4445611|J003274445|CTA:2.1.2.09.1.020": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "cobranza",
      "nombre": "Comisiones de cobranza",
      "tipo": "GASTO",
      "cuenta": "7.1.3.22.1.001",
      "cc": "",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [
        "E454280671",
        "E853416149"
      ],
      "terminos": [
        "COMISION",
        "COBRANZA"
      ],
      "documentos": {
        "3399166|E454280671": {
          "inicio": "2026-10",
          "meses": 9,
          "revision": ""
        },
        "3399226|E853416149": {
          "inicio": "2026-10",
          "meses": 9,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "embarque_crm",
      "nombre": "Embarques · cruce CRM",
      "tipo": "TRANSITO",
      "cuenta": "1.2.1.01.1.006",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 1,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "CRM5331|J003439940": {
          "inicio": "2026-08",
          "meses": 1,
          "revision": ""
        },
        "012563275CRM5331|J003439940": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "vasos",
      "nombre": "BRICKMAN · vasos uso interno",
      "tipo": "GASTO",
      "cuenta": "7.1.3.37.1.008",
      "cc": "",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [
        "J401149316"
      ],
      "terminos": [
        "VASOS",
        "USO INTERNO"
      ],
      "documentos": {
        "23517|J401149316": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "aa",
      "nombre": "REFRIELECTRIC · mantenimiento A/A",
      "tipo": "GASTO",
      "cuenta": "7.1.3.11.1.004",
      "cc": "01.01.080.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 1,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "133|J502729410": {
          "inicio": "2026-07",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "bolsas",
      "nombre": "Bolsas de embalaje",
      "tipo": "GASTO",
      "cuenta": "7.1.3.39.1.001",
      "cc": "01.01.089.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [
        "J500124732"
      ],
      "terminos": [
        "BOLSAS"
      ],
      "documentos": {
        "1123|J500124732": {
          "inicio": "2026-08",
          "meses": 1,
          "revision": "Referencia indica julio, inicio sugerido agosto: confirmar reconocimiento."
        },
        "1213|J500124732": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": "Saldo residual: conciliar redondeo antes de amortizar."
        },
        "1246|J500124732": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "1258|J500124732": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "etiquetas",
      "nombre": "Etiquetas térmicas",
      "tipo": "GASTO",
      "cuenta": "7.1.3.40.1.001",
      "cc": "01.01.089.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [
        "J003481157"
      ],
      "terminos": [
        "ETIQUETAS",
        "TERMICAS"
      ],
      "documentos": {
        "18431|J003481157": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "toyo_5162",
      "nombre": "TOYO F/5162 · mantenimiento",
      "tipo": "GASTO",
      "cuenta": "7.1.3.44.1.006",
      "cc": "01.01.089.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 1,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "5162|J411134902": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "intelix",
      "nombre": "INTELIX · 12% CD / 88% personal",
      "tipo": "GASTO",
      "cuenta": "7.1.3.18.1.006",
      "cc": "DISTRIBUCION_INTELIX",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [
        "J000033870"
      ],
      "terminos": [
        "TECNOLOGIA",
        "INFRAESTRUCTURA"
      ],
      "documentos": {
        "34450|J000033870": {
          "inicio": "2026-12",
          "meses": 2,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "oriandes",
      "nombre": "ORIANDES · tránsito por conciliar",
      "tipo": "TRANSITO",
      "cuenta": "1.2.1.01.1.006",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 1,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "FACSERIEA14674|J075892186": {
          "inicio": "2026-07",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "FACSERIEA14676|J075892186": {
          "inicio": "2026-07",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "14688|J075892186": {
          "inicio": "2026-07",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "14690|J075892186": {
          "inicio": "2026-08",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "14692|J075892186": {
          "inicio": "2026-08",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "14701|J075892186": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "14703|J075892186": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "14716|J075892186": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "14714|J075892186": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "14725|J075892186": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "14727|J075892186": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        },
        "14729|J075892186": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": "Saldo en tránsito: verificar recuperación/contrapartida; no dar por cerrado."
        }
      },
      "recurrente": false
    }
  ],
  "SILLACA": [
    {
      "id": "activo_fijo_exceso",
      "nombre": "Activo fijo · exceso de abonos",
      "tipo": "ACTIVO FIJO",
      "cuenta": "1.2.1.01.1.006",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 1,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "44004|J402783680": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": "Conciliar doble aplicación de activo fijo; no amortizar."
        },
        "7307|J298390336": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": "Conciliar doble aplicación de activo fijo; no amortizar."
        }
      },
      "recurrente": false
    },
    {
      "id": "nomina_212091006",
      "nombre": "Nómina · otras remuneraciones",
      "tipo": "NOMINA",
      "cuenta": "2.1.2.09.1.006",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "2.1.2.09.1.006",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4444509|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4444512|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4444761|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4444765|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4445216|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_713221003",
      "nombre": "Gasto · otras comisiones",
      "tipo": "GASTO",
      "cuenta": "7.1.3.22.1.003",
      "cc": "",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "7.1.3.22.1.003",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4444509|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4444512|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4444761|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4444765|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4445216|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4445422|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4445425|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_212091014",
      "nombre": "Nómina · alimentación",
      "tipo": "BENEFICIO ALIMENTACION",
      "cuenta": "2.1.2.09.1.014",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "2.1.2.09.1.014",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4445314|J003274445|CTA:2.1.2.09.1.014": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4445315|J003274445|CTA:2.1.2.09.1.014": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_713221002",
      "nombre": "Gasto · comisión de alimentación",
      "tipo": "GASTO",
      "cuenta": "7.1.3.22.1.002",
      "cc": "",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "7.1.3.22.1.002",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4445314|J003274445|CTA:7.1.3.22.1.002": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4445315|J003274445|CTA:7.1.3.22.1.002": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_212091020",
      "nombre": "Nómina · BEE",
      "tipo": "BEE (BONIFICACION ESPECIAL)",
      "cuenta": "2.1.2.09.1.020",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "2.1.2.09.1.020",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4445422|J003274445|CTA:2.1.2.09.1.020": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4445425|J003274445|CTA:2.1.2.09.1.020": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_ambigua",
      "nombre": "CESTATICKET · líneas ambiguas ya aplicadas",
      "tipo": "",
      "cuenta": "",
      "cc": "",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 1,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4424318|J003274445": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": "Referencia sin COMISION; verificar documento original si queda saldo. No amortizar."
        },
        "4424447|J003274445": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": "Referencia sin COMISION; verificar documento original si queda saldo. No amortizar."
        },
        "4424852|J003274445": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": "Referencia sin COMISION; verificar documento original si queda saldo. No amortizar."
        }
      },
      "recurrente": false
    },
    {
      "id": "cobranza",
      "nombre": "Comisiones de cobranza",
      "tipo": "GASTO",
      "cuenta": "7.1.3.22.1.001",
      "cc": "",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [
        "E084350994",
        "E454280671"
      ],
      "terminos": [
        "COMISION",
        "COBRANZA"
      ],
      "documentos": {
        "95564|E454280671": {
          "inicio": "2026-10",
          "meses": 8,
          "revision": ""
        },
        "95651|E084350994": {
          "inicio": "2026-10",
          "meses": 8,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "etiquetas",
      "nombre": "Etiquetas térmicas",
      "tipo": "GASTO",
      "cuenta": "7.1.3.40.1.001",
      "cc": "01.01.089.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [
        "J003481157"
      ],
      "terminos": [
        "ETIQUETAS",
        "TERMICAS"
      ],
      "documentos": {
        "18430|J003481157": {
          "inicio": "",
          "meses": 0,
          "revision": "Confirmar DIC/ENE.26: ¿diciembre 2026 a enero 2027?"
        }
      },
      "recurrente": true
    },
    {
      "id": "paletas_795",
      "nombre": "INMACECA F/795 · paletas",
      "tipo": "GASTO",
      "cuenta": "7.1.3.37.1.008",
      "cc": "01.01.089.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 7,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "795|J314705849": {
          "inicio": "2026-12",
          "meses": 7,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "intelix",
      "nombre": "INTELIX · 12% CD / 88% personal",
      "tipo": "GASTO",
      "cuenta": "7.1.3.18.1.006",
      "cc": "DISTRIBUCION_INTELIX",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [
        "J000033870"
      ],
      "terminos": [
        "TECNOLOGIA",
        "INFRAESTRUCTURA"
      ],
      "documentos": {
        "34449|J000033870": {
          "inicio": "2026-12",
          "meses": 2,
          "revision": ""
        }
      },
      "recurrente": true
    }
  ],
  "PRISMA": [
    {
      "id": "activo_fijo",
      "nombre": "Activo fijo · cruces AF",
      "tipo": "ACTIVO FIJO",
      "cuenta": "1.2.1.01.1.006",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 1,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "3|V244977940": {
          "inicio": "2026-08",
          "meses": 1,
          "revision": ""
        },
        "130|J507149935": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": ""
        },
        "REF|ACTIVO090000284|J507149935": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": ""
        },
        "44362|J402783680": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "REF|ACTIVO032003428|J402783680": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "nomina_212091006",
      "nombre": "Nómina · otras remuneraciones",
      "tipo": "NOMINA",
      "cuenta": "2.1.2.09.1.006",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "2.1.2.09.1.006",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4444455|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4444456|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4444808|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4444809|J003274445|CTA:2.1.2.09.1.006": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_713221003",
      "nombre": "Gasto · otras comisiones",
      "tipo": "GASTO",
      "cuenta": "7.1.3.22.1.003",
      "cc": "",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "7.1.3.22.1.003",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4444455|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4444456|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4444808|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4444809|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        },
        "4445798|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4445815|J003274445|CTA:7.1.3.22.1.003": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_212091014",
      "nombre": "Nómina · alimentación",
      "tipo": "BENEFICIO ALIMENTACION",
      "cuenta": "2.1.2.09.1.014",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "2.1.2.09.1.014",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4445773|J003274445|CTA:2.1.2.09.1.014": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4445774|J003274445|CTA:2.1.2.09.1.014": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_713221002",
      "nombre": "Gasto · comisión de alimentación",
      "tipo": "GASTO",
      "cuenta": "7.1.3.22.1.002",
      "cc": "",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "7.1.3.22.1.002",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4445773|J003274445|CTA:7.1.3.22.1.002": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4445774|J003274445|CTA:7.1.3.22.1.002": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "nomina_212091020",
      "nombre": "Nómina · BEE",
      "tipo": "BEE (BONIFICACION ESPECIAL)",
      "cuenta": "2.1.2.09.1.020",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.1.006",
      "meses": 0,
      "activo": true,
      "nomina": "2.1.2.09.1.020",
      "nits": [],
      "terminos": [],
      "documentos": {
        "4445798|J003274445|CTA:2.1.2.09.1.020": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        },
        "4445815|J003274445|CTA:2.1.2.09.1.020": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": true
    },
    {
      "id": "inprofuego",
      "nombre": "INPROFUEGO · recuperación 54%/37%",
      "tipo": "TRANSITO",
      "cuenta": "1.2.1.01.1.006",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 1,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "80471|J305005249": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "80476|J305005249": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "80500|J305005249": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "80501|J305005249": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "80502|J305005249": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "80503|J305005249": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "80509|J305005249": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "RECUPOCT26|J000033927": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "RECUPOCT26|J311592210": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "epa_cruce",
      "nombre": "Vigilancia EPA · recuperación · cruce",
      "tipo": "TRANSITO",
      "cuenta": "1.2.1.01.1.006",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 1,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "FACSERIEA14675|J075892186": {
          "inicio": "2026-07",
          "meses": 1,
          "revision": ""
        },
        "FACSERIEA14677|J075892186": {
          "inicio": "2026-07",
          "meses": 1,
          "revision": ""
        },
        "14689|J075892186": {
          "inicio": "2026-07",
          "meses": 1,
          "revision": ""
        },
        "14691|J075892186": {
          "inicio": "2026-08",
          "meses": 1,
          "revision": ""
        },
        "14693|J075892186": {
          "inicio": "2026-08",
          "meses": 1,
          "revision": ""
        },
        "879|J000033927": {
          "inicio": "2026-08",
          "meses": 1,
          "revision": ""
        },
        "14702|J075892186": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": ""
        },
        "14704|J075892186": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": ""
        },
        "892|J000033927": {
          "inicio": "2026-09",
          "meses": 1,
          "revision": ""
        },
        "14717|J075892186": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "14715|J075892186": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "924|J000033927": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "14726|J075892186": {
          "inicio": "2026-10",
          "meses": 1,
          "revision": ""
        },
        "962|J000033927": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "epa_abierto",
      "nombre": "Vigilancia EPA · recuperación · pendiente",
      "tipo": "TRANSITO",
      "cuenta": "1.2.1.01.1.006",
      "cc": "00.00.000.00",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 1,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "14728|J075892186": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": "Falta identificar la recuperación de EPA; conservar tránsito."
        },
        "14730|J075892186": {
          "inicio": "2026-11",
          "meses": 1,
          "revision": "Falta identificar la recuperación de EPA; conservar tránsito."
        }
      },
      "recurrente": false
    }
  ]
};
// V61.3: cuentas/CC informados en validación de las cuatro casas.
// No se extrapolan a facturas nuevas; se conservan las alertas de plazo y saldo.
const REGLAS_VALIDACION_613:Record<string,ReglaAmort[]> = {
  "BEVAL": [
    {
      "id": "produsoft_suscripcion",
      "nombre": "PRODUSOFT · suscripción anual",
      "tipo": "GASTO",
      "cuenta": "7.1.3.41.1.005",
      "cc": "01.01.082.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "3394109|E005013485": {
          "inicio": "",
          "meses": 12,
          "revision": "Confirmar inicio y saldo de apertura: contrato anterior a julio; histórico de USD 160 por cuota."
        }
      },
      "recurrente": false
    },
    {
      "id": "eprac_software",
      "nombre": "EPRAC · mantenimiento software",
      "tipo": "GASTO",
      "cuenta": "7.1.3.41.1.005",
      "cc": "01.01.089.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "3403708|E310145638": {
          "inicio": "2026-11",
          "meses": 8,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "dieselelectric_mtto",
      "nombre": "DIESELELECTRIC · mantenimiento planta",
      "tipo": "GASTO",
      "cuenta": "7.1.3.11.3.002",
      "cc": "01.01.080.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "573|J408081997": {
          "inicio": "",
          "meses": 0,
          "revision": "Saldo negativo en Bs.; conciliar exceso de aplicación antes de amortizar."
        }
      },
      "recurrente": false
    },
    {
      "id": "hcm_prestamo",
      "nombre": "Póliza HCM y préstamo no cobrado",
      "tipo": "GASTO",
      "cuenta": "7.1.1.09.1.998",
      "cc": "01.01.080.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "REF|PLZAHCMYPRESTAMONOCOBRADADIC26JUN27|ND": {
          "inicio": "",
          "meses": 0,
          "revision": "Separar póliza y préstamo; validar NIT, contrapartida y plazo con auxiliar. Cuenta y CC informados, no autorización de cuota."
        }
      },
      "recurrente": false
    }
  ],
  "SILLACA": [
    {
      "id": "eprac_software",
      "nombre": "EPRAC · mantenimiento software",
      "tipo": "GASTO",
      "cuenta": "7.1.3.41.1.005",
      "cc": "01.01.089.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "99230|E3101456382": {
          "inicio": "2026-11",
          "meses": 8,
          "revision": ""
        }
      },
      "recurrente": false
    }
  ],
  "PRISMA": [
    {
      "id": "multiservicios_edificio",
      "nombre": "Multiservicios LJ Ramírez · mantenimiento edificio",
      "tipo": "GASTO",
      "cuenta": "7.1.3.11.1.001",
      "cc": "HC_TOTAL",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "418|J503571900": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "seantel_ups",
      "nombre": "SEANTEL · baterías UPS",
      "tipo": "GASTO",
      "cuenta": "7.1.3.41.1.001",
      "cc": "01.01.080.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "476|J406634980": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "assistai_servicios",
      "nombre": "ASSISTAI · servicios de implementación y desarrollo",
      "tipo": "GASTO",
      "cuenta": "7.1.3.41.1.005",
      "cc": "01.01.082.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "5|J507743705": {
          "inicio": "2026-12",
          "meses": 2,
          "revision": ""
        },
        "6|J507743705": {
          "inicio": "2026-12",
          "meses": 7,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "anthropic_suscripciones",
      "nombre": "ANTHROPIC · suscripciones",
      "tipo": "GASTO",
      "cuenta": "7.1.3.41.1.004",
      "cc": "01.01.082.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "849|E861696045": {
          "inicio": "",
          "meses": 1,
          "revision": "Saldo negativo: revisar aplicaciones antes de amortizar."
        },
        "897|E861696045": {
          "inicio": "",
          "meses": 1,
          "revision": "Confirmar mes de reconocimiento y saldo residual ya aplicado; referencia con fecha inconsistente."
        }
      },
      "recurrente": false
    },
    {
      "id": "monday_suscripcion",
      "nombre": "MONDAY · suscripción anual",
      "tipo": "GASTO",
      "cuenta": "7.1.3.41.1.004",
      "cc": "01.01.082.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "855|E514744887": {
          "inicio": "",
          "meses": 12,
          "revision": "Fechas de inicio y fin inconsistentes en factura; confirmar período."
        }
      },
      "recurrente": false
    },
    {
      "id": "montiel_implementacion",
      "nombre": "José Montiel · implementación",
      "tipo": "GASTO",
      "cuenta": "7.1.3.41.1.005",
      "cc": "01.01.082.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "860|E702390352": {
          "inicio": "",
          "meses": 0,
          "revision": "Confirmar plazo de implementación no indicado en referencia."
        }
      },
      "recurrente": false
    },
    {
      "id": "nord_anualidad",
      "nombre": "NORD SECURITY · anualidad F/887",
      "tipo": "GASTO",
      "cuenta": "7.1.3.41.1.004",
      "cc": "01.01.082.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "887|E851599364": {
          "inicio": "2026-09",
          "meses": 12,
          "revision": "Confirmar plazo residual: referencia anual pero las cuotas históricas de USD 706,67 no corresponden a 12 meses. No aplica a F/868."
        }
      },
      "recurrente": false
    },
    {
      "id": "clover_analista",
      "nombre": "CLOVER Internacional · servicio analista",
      "tipo": "GASTO",
      "cuenta": "7.1.3.21.1.001",
      "cc": "01.01.080.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "900318224|J000420009": {
          "inicio": "2026-12",
          "meses": 1,
          "revision": ""
        }
      },
      "recurrente": false
    },
    {
      "id": "roam_licencia",
      "nombre": "ROAM · licencias cloud",
      "tipo": "GASTO",
      "cuenta": "7.1.3.41.1.004",
      "cc": "01.01.082.01",
      "contrapartida": "1.2.1.01.2.006",
      "meses": 0,
      "activo": true,
      "nomina": "",
      "nits": [],
      "terminos": [],
      "documentos": {
        "951|E158257200": {
          "inicio": "",
          "meses": 1,
          "revision": "Confirmar mes de reconocimiento y saldo residual ya parcialmente aplicado."
        }
      },
      "recurrente": false
    }
  ]
};
for(const [empresa,reglas] of Object.entries(REGLAS_VALIDACION_613)) REGLAS_AMORT[empresa].push(...reglas);
export const PENDIENTES_AMORT:Record<string,string[]> = {
  "BEVAL": [],
  "SILLACA": [],
  "PRISMA": [
    "868|E851599364",
    "662|J505859617"
  ]
};
