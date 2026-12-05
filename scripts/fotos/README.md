# Tratamento profissional das fotos de imóveis

`tratar_fotos.py` faz, em cada foto:
1. **Remove a marca da Domus** (logo "DOMUS Corretores Associados", centralizada, escala = largura/1440). O mapa da marca foi estimado a partir de 159 fotos e está em `imoveis/tratadas/modelos/domus-alpha.jpg` no Storage. A área da marca é refeita pelo modelo de IA **LaMa** (`big-lama.pt`, mesmo tipo de ferramenta do Remover do Photoshop).
2. **Endireita** inclinações de até 2,5° pelas linhas verticais.
3. **Ajuste estilo Lightroom**: balanço de branco nos meios-tons, exposição, níveis, sombras e altas luzes (CLAHE suave), curva leve, vibrância e nitidez de saída.
4. Lado maior até 1920 px, JPEG 88.

Requisitos: `pip install torch opencv-python numpy` e o modelo
`https://github.com/enesmsahin/simple-lama-inpainting/releases/download/v0.1.0/big-lama.pt`.

Uso: `python tratar_fotos.py entrada.jpg saida.jpg` (CPU, ~2 s por foto).

Regras (CRECI e CDC): arrumar é permitido (marca, fio, lixeira); alterar o imóvel não. Textos escritos sobre a foto pelo agenciador exigem máscara feita à mão.
