
# PontoAI - Guia de Deploy Google Cloud (GCP)

Este projeto está pronto para ser hospedado no **Cloud Run** ou integrado ao ecossistema **Vertex AI**.

## 🐳 Deploy via Docker (Recomendado)

1. **Construir a imagem:**
   ```bash
   docker build -t gcr.io/[PROJECT_ID]/ponto-ai-turbo .
   ```

2. **Enviar para o Google Container Registry:**
   ```bash
   docker push gcr.io/[PROJECT_ID]/ponto-ai-turbo
   ```

3. **Implantar no Cloud Run:**
   - Acesse o Console do GCP.
   - Selecione Cloud Run -> Criar Serviço.
   - Escolha a imagem que você acabou de enviar.
   - **IMPORTANTE:** Adicione a Variável de Ambiente `API_KEY` com sua chave do Gemini nas configurações de "Variáveis e Segredos".

## 🛠️ Tecnologias de Produção
- **Servidor:** Nginx Alpine (Ultra leve)
- **Runtime:** Node.js 20 (Build Stage)
- **Infra:** Docker Multi-stage
