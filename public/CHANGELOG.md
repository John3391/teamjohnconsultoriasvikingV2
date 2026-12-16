# Histórico de atualizações

## 2026-12-16 — Cargas na nuvem, monitor de progressão, alertas de fadiga e servidor atualizado
- **Salvamento em nuvem das cargas editadas pelo aluno**: ajustes de carga em acessórios e exercícios em `%1RM` agora são persistidos automaticamente na nuvem com indicador real de sincronização, histórico (`loadChangeLogs`) e salvamento garantido ao sair do app.
- **Monitoramento e ideias de progressão para o treinador**: novo painel unificado de progressão com sugestões inteligentes (aumento de carga, repetições, séries, técnica ou deload), histórico de cargas ajustadas pelos alunos e aplicação direta no treino.
- **Alertas de fadiga por bloco e semana**: avisos visuais nos blocos, semanas, exercícios e tela inicial do aluno para sinalizar acúmulo de fadiga (RPE alto, sobrecarga e risco de ceder) antes de comprometer a performance.
- **Servidor Express/Vite corrigido e otimizado**: nova rota `/api/status`, bloqueio `404` JSON para `/api/*` (evitando vazamento de código fonte no Vite), cache em memória com escrita atômica, sincronização não-bloqueante no boot, correção do fallback de modelos Gemini em `/api/ai-video-feedback` e modo produção (`npm run start:prod`).

## 2026-12-14 — Gemini IA por voz no consumo diário e abas mais limpas
- Integração corrigida com a chave paga da API do Gemini no Vercel (`Gemini_API_Key` / `GEMINI_API_KEY`) e atualização para os modelos atuais (`gemini-3.8-flash`, `gemini-3.5-transcribe` e fallback `gemini-3.5-flash-lite`).
- Novo atalho direto **“Falar o que Comi (IA)”** na tela inicial do aluno e prévia **Antes → Depois no Consumo Diário** antes de somar calorias e macros do dia.
- Limpeza visual da janela de Dieta e diferenciação clara por cores e funções em todas as abas do aplicativo (Treinos, Mapa & Eventos, 1RMs, Calendário, Diário & IA, Dieta Postada, Histórico, Painel, Evolução e Perfil).

## 2026-12-13 — Correções mobile, estabilidade, ordem de botões e testes máximos
- Correção da visualização da ficha de treino no celular: modal em tela cheia via portal com safe-area no topo/rodapé, botão fechar sem sobreposição e histórico rolável para liberar mais espaço para as séries.
- Correção do contexto de empilhamento (stacking context) em animações CSS e ajuste de camadas (`z-index`) para timer de descanso, mídia, notas rápidas e planejamento inteligente.
- Fluxo sequencial de treinos refinado nas pastas de semanas, no swipe, no modo foco e no acesso rápido offline, sem sobrescrever o exercício ou treino concluído selecionado.
- Correção de erros de execução: remoção da Nota Rápida, trocas aprovadas e persistência de dieta, proteção de preview do treinador no Perfil, cálculos/exclusões no Financeiro e Evolução, bloqueio de envio durante conversão de mídia no Chat e proteção do overlay de aluno bloqueado.
- Padronização da ordem de botões em modais e cards (`Cancelar` à esquerda, ação principal à direita, ações destrutivas separadas e CTA de concluir treino em destaque dourado).
- Suporte a eventos de **Dia de Teste Máximo** no calendário e na periodização, além de melhorias de segurança ao editar alunos.

## 2026-12-11 — Apresentação simplificada de treinos no celular
- Novo modo simplificado de apresentação dos treinos no celular e tela inicial mais direta para o aluno.
- Otimização do pré-cache do PWA e carregamento sob demanda dos módulos de exportação e conversão HEIC.

## 2026-12-08 — Pastas de semanas mais organizadas
- O aluno pode escolher entre ver todas as semanas ou apenas a semana atual.
- Semanas concluídas ficam minimizadas por padrão e podem ser expandidas.
- O histórico de novidades passa a ficar disponível dentro do aplicativo.
- Correção na confirmação do salvamento do treino quando já há uma sincronização em andamento.
- Aba interna de novidades removida para simplificar a navegação; a ação “Atualizar App” continua disponível.
- Cabeçalho mais compacto em telas intermediárias para evitar cortes no título.

## 2026-12-07 — Sincronização e entrega de treinos
- Melhorias na sincronização de dados e na priorização do armazenamento.
- Edições de treinos são preservadas até a entrega ao aluno.
- Correção no fluxo de senha para acessos diretos de alunos.

## 2026-12-06 — PDFs e cópias de segurança
- Aquecimentos prescritos passam a aparecer nos PDFs de treino.
- Ajustes na sincronização de backups e na entrega de treinos.

## 2026-12-04 — Treinos e recursos de inteligência artificial
- Nova apresentação das pastas de treino.
- Sugestões diárias de receitas e recursos de voz para o acompanhamento.
- Melhorias no tratamento de erros e no carregamento de fotos dos alunos.

## 2026-12-03 — Melhorias de IA, sincronização e modalidades
- Aprimoramentos no registro de refeições, na triagem de decisões e nos recursos de IA.
- Otimizações de sincronização, desempenho e uso de armazenamento.
- Inclusão de modalidades e opções adicionais de treinamento.

## 2026-12-02 — Cadastro e organização de alunos
- Melhorias na prevenção de cadastros duplicados e na organização de backups.

## 2026-12-01 — Acessibilidade e acompanhamento
- Melhorias de acessibilidade e personalização.
- Novos recursos para tarefas do treinador e organização dos exercícios.
