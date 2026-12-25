FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN pip install --no-cache-dir aiohttp==3.14.5 && useradd -u 1000 app
WORKDIR /srv
COPY *.py ./
COPY web ./web
USER app
EXPOSE 8160
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8160/health', timeout=4)"
CMD ["python", "app.py"]
