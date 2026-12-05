# Estradas do Brasil — Game Design

> Corrida onde **ganha quem chega com menos estrago**, não quem chega primeiro.

## Pesquisa (o que é real, antes de exagerar)

- **Buracos são o problema nº 1.** A Pesquisa CNT de Rodovias 2025 contou 2.146 pontos
  críticos, e 1.716 deles (mais de 80%) eram buracos grandes. Na edição de 2026 os pontos
  críticos subiram 45%, para 3.119. Pavimento ruim custou R$ 6,3 bi extras a transportadores
  em 2025.
- **Sinalização falha:** cerca de 29% das curvas perigosas não têm sinalização; lombadas sem
  pintura e "tartarugas" soltas são piada recorrente.
- **Protestos virais com buracos:** bananeira plantada em buraco (Ubatuba-SP, Boa Vista-RR),
  morador "pescando" em buraco alagado (Mariana-MG), capivara de IA num buraco (Itajubá-MG),
  buracos pintados de verde e amarelo na Copa, vaca presa num buraco.
- **Memes de cidade:** Acre "não existe", ETs de Varginha (1996), Taubaté (a vaca/"grávida de
  Taubaté"), Itu "tudo é grande", nomes como Xique-Xique, Pindamonhangaba, Quixeramobim.
- **BR-319 e Transamazônica:** atoleiros de quilômetros na época de chuva, caminhão parado por
  dias. É o chefe final.
- Do dia a dia: animais soltos na pista (vaca, cavalo, jegue, capivara, cachorro dormindo),
  carroça, "obras" eternas com pare-e-siga, blitz, radar, pedágio, ambulantes no semáforo
  (água, biscoito Globo, carregador), malabaristas.

## Regras centrais

| Regra | Detalhe |
|---|---|
| Vitória | Menor **% de dano** na chegada. Tempo só desempata. |
| Tempo limite | Cada rota tem limite. Passou do tempo, cada 2 s viram +1% de dano ("diária do guincho"). |
| Paciência do caminhoneiro | Abaixo de 25 km/h a barra do caminhoneiro esvazia, a buzina piora. Zerou: +4% de dano ("encostada do bitrem") e a barra recomeça. |
| Fiscalização | Blitz: pare dentro da faixa ou leva multa (+5%). Radar: acima do limite, +3%. Pare-e-siga: furar o PARE, +4%. Pedágio: cobra 3% de dano (não aceita Pix). |
| Gente | Ninguém se machuca nunca. Pedestres pulam fora, comicamente. Bater em barraca/carrinho estraga **o seu** carro. |

## Dano

- Fonte: impacto de suspensão (velocidade de compressão ao bater no fundo), raspagem do
  assoalho (depende da altura livre), colisões com objetos/animais/carros, multas.
- Multiplicador = 1 / durabilidade; suspensão absorve buraco; altura livre reduz raspagem.
- HUD: % + "Conta da oficina: R$ …" (custo-base do veículo × dano).
- Visual: amassados (deformação de vértices), farol quebrado, para-choque pendurado, fumaça,
  pneu furado, calota saindo rolando.
- Fim de prova: **nota fiscal da oficina** com cada pancada, e o replay do pior impacto.

## Veículos (0–10; Uno quebra a escala)

| Veículo | Dur. | Susp. | Dirig. | Vel. | Altura | Nota |
|---|---|---|---|---|---|---|
| Fiat Uno com escada | **99** | 7 | 6 | 6 | 7 | Imortal. Lendário. |
| VW Gol | 5 | 5 | 6 | 7 | 5 | |
| VW Gol rebaixado | 4 | 2 | 7 | 7 | 1 | Raspa em tudo |
| Fusca | 6 | 6 | 4 | 3 | 7 | Do vovô |
| Chevrolet Celta | 4 | 4 | 6 | 6 | 5 | |
| Fiat Palio | 5 | 5 | 5 | 6 | 5 | |
| VW Kombi | 6 | 4 | 2 | 3 | 6 | Pão de forma |
| Hyundai HB20 | 5 | 5 | 7 | 7 | 4 | |
| Chevrolet Onix | 5 | 5 | 7 | 8 | 4 | |
| Toyota Hilux | 8 | 9 | 4 | 7 | 10 | Desbloqueável |
| Ford Ka | 4 | 4 | 7 | 6 | 4 | |
| Honda CG 160 | 2 | 6 | 9 | 6 | 7 | Moto |
| Honda Biz | 1 | 4 | 9 | 3 | 6 | Moto |
| Yamaha Fazer | 2 | 6 | 10 | 9 | 6 | Moto |

Sem logotipos: todos os modelos são genéricos; arquivos importados passam por limpeza de
emblemas (`badge`, `logo`, `emblem` são ocultados no carregamento).

## Rivais (IA)

- **Vô Ademir** (Fusca): devagar, desvia de tudo, freia antes de buraco.
- **Wesley Motoboy** (CG 160): acelera sempre, costura, raramente desvia.
- **Rafinha do Gol Rebaixado**: anda no meio e raspa toda lombada.
- **Dona Cida da Kombi**: média, mas não desvia rápido.
- **Seu Jorge da Hilux**: passa por cima de tudo, desvia pouco.

## Rotas

| # | Rota | Clima | Obstáculos marcantes |
|---|---|---|---|
| 1 | Taubaté (SP) – Via Dutra | Dia | Vacas, lombadas, ambulantes |
| 2 | Pindamonhangaba (SP) | Dia | Obras eternas, cones, pare-e-siga, radar |
| 3 | Varginha (MG) | Entardecer | ETs na beira, buracos "de pouso", blitz |
| 4 | Itu (SP) | Dia | Tudo gigante: buraco, cone, lombada |
| 5 | Xique-Xique (BA) | Sol forte | Terra, jegues, carroças, cabras |
| 6 | Quixeramobim (CE) | Sertão | Jegues, terra, pedágio, malabaristas |
| 7 | Rumo ao Acre | Neblina | A estrada some, GPS "recalculando" pra sempre |
| 8 | BR-319 (Manaus–Porto Velho) | Noite + chuva | Lama, crateras, caminhão tombado — chefe final |
| ★ | Modo Carnaval (Salvador) | Noite | Foliões, confete, trio, desbloqueável |

Placas: "Buraco a 50 m (e a 51, 52, 53…)", "Obra concluída em 1998 — previsão", "Bem-vindo ao
Acre (?)", "Recalculando…", "Cuidado: ET atravessando", "Itu: aqui até o buraco é grande".

## Obstáculos

Buraco pequeno, médio, cratera, buraco com peixe, buraco com bananeira, buraco com piquenique
de família, lombada sem pintura, tartarugas, trecho de terra, lama, alagamento, obras com
cones, pare-e-siga, vaca, cavalo, jegue, capivara, cachorro dormindo, árvore caída, caminhão
tombado (melancias ou cerveja), carroça, blitz, radar, pedágio, ambulantes (água, biscoito
Globo, carregador), malabaristas e dançarinos, bêbado andando torto, chuva súbita, neblina,
noite sem iluminação.
