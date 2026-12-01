FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py organizer.py page.html ./
COPY static ./static
ENV PORT=8000
ENV BRIGHTPATH_DB=/data/registrations.sqlite3
EXPOSE 8000
CMD ["sh", "-c", "umask 077 && exec gunicorn --bind 0.0.0.0:${PORT} --workers 2 app:application"]
