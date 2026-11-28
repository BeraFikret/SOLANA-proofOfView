/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/proofreview.json`.
 */
export type Proofreview = {
  "address": "DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo",
  "metadata": {
    "name": "proofreview",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Created with Anchor"
  },
  "instructions": [
    {
      "name": "initializeMerchant",
      "discriminator": [
        7,
        90,
        74,
        38,
        99,
        111,
        142,
        77
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "merchant",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  114,
                  99,
                  104,
                  97,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "authority"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "moderator",
          "type": "pubkey"
        },
        {
          "name": "attester",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "redactReview",
      "discriminator": [
        45,
        52,
        17,
        111,
        160,
        255,
        197,
        78
      ],
      "accounts": [
        {
          "name": "moderator",
          "signer": true,
          "relations": [
            "merchant"
          ]
        },
        {
          "name": "merchant",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  114,
                  99,
                  104,
                  97,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "merchant.authority",
                "account": "merchantConfig"
              }
            ]
          },
          "relations": [
            "productStats"
          ]
        },
        {
          "name": "productStats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  100,
                  117,
                  99,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "merchant"
              },
              {
                "kind": "account",
                "path": "productStats.productIdHash",
                "account": "productStats"
              }
            ]
          }
        },
        {
          "name": "review",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "reason",
          "type": "u8"
        }
      ]
    },
    {
      "name": "registerProduct",
      "discriminator": [
        224,
        97,
        195,
        220,
        124,
        218,
        78,
        43
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true,
          "relations": [
            "merchant"
          ]
        },
        {
          "name": "merchant",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  114,
                  99,
                  104,
                  97,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "authority"
              }
            ]
          }
        },
        {
          "name": "productStats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  100,
                  117,
                  99,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "merchant"
              },
              {
                "kind": "arg",
                "path": "productIdHash"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "productIdHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "submitReview",
      "discriminator": [
        106,
        30,
        50,
        83,
        89,
        46,
        213,
        239
      ],
      "accounts": [
        {
          "name": "feePayer",
          "writable": true,
          "signer": true
        },
        {
          "name": "attester",
          "signer": true,
          "relations": [
            "merchant"
          ]
        },
        {
          "name": "merchant",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  114,
                  99,
                  104,
                  97,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "merchant.authority",
                "account": "merchantConfig"
              }
            ]
          },
          "relations": [
            "productStats"
          ]
        },
        {
          "name": "productStats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  100,
                  117,
                  99,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "merchant"
              },
              {
                "kind": "account",
                "path": "productStats.productIdHash",
                "account": "productStats"
              }
            ]
          }
        },
        {
          "name": "review",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  118,
                  105,
                  101,
                  119
                ]
              },
              {
                "kind": "account",
                "path": "productStats"
              },
              {
                "kind": "arg",
                "path": "orderRef"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "orderRef",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "rating",
          "type": "u8"
        },
        {
          "name": "tagsBitmask",
          "type": "u32"
        },
        {
          "name": "commentHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "merchantConfig",
      "discriminator": [
        184,
        154,
        125,
        252,
        112,
        73,
        0,
        144
      ]
    },
    {
      "name": "productStats",
      "discriminator": [
        158,
        11,
        6,
        135,
        101,
        103,
        153,
        47
      ]
    },
    {
      "name": "reviewAccount",
      "discriminator": [
        119,
        177,
        213,
        232,
        143,
        161,
        255,
        66
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "invalidRating",
      "msg": "rating 1..=5 olmali"
    },
    {
      "code": 6001,
      "name": "invalidTags",
      "msg": "tanimsiz etiket biti"
    },
    {
      "code": 6002,
      "name": "alreadyRedacted",
      "msg": "yorum zaten kaldirilmis"
    },
    {
      "code": 6003,
      "name": "invalidReason",
      "msg": "redaction_reason 1..=3 olmali"
    },
    {
      "code": 6004,
      "name": "overflow",
      "msg": "sayac tasmasi"
    },
    {
      "code": 6005,
      "name": "wrongProduct",
      "msg": "yorum bu urune ait degil"
    }
  ],
  "types": [
    {
      "name": "merchantConfig",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "moderator",
            "type": "pubkey"
          },
          {
            "name": "attester",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "productStats",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "merchant",
            "type": "pubkey"
          },
          {
            "name": "productIdHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "ratingCounts",
            "type": {
              "array": [
                "u32",
                5
              ]
            }
          },
          {
            "name": "redactedCounts",
            "type": {
              "array": [
                "u32",
                5
              ]
            }
          },
          {
            "name": "totalReviews",
            "type": "u32"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "reviewAccount",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "product",
            "type": "pubkey"
          },
          {
            "name": "rating",
            "type": "u8"
          },
          {
            "name": "tagsBitmask",
            "type": "u32"
          },
          {
            "name": "commentHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "reviewStatus"
              }
            }
          },
          {
            "name": "redactionReason",
            "type": "u8"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "redactedAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "reviewStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "active"
          },
          {
            "name": "redacted"
          }
        ]
      }
    }
  ]
};
