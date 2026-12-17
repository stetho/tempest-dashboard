FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y git && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# tempest-analytics is installed on its own so the layers above stay cached.
# ANALYTICS_REF is the commit to install; the deploy workflow passes the
# latest one. A local build without it installs main.
ARG ANALYTICS_REF=main
RUN pip install --no-cache-dir "git+https://github.com/stetho/tempest-analytics.git@${ANALYTICS_REF}"

COPY . .

ENV PYTHONUNBUFFERED=1

CMD ["python", "app.py"]