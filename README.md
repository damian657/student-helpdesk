# Campus Connect

Campus Connect is an AI-powered student help desk built with FastAPI, plain HTML/CSS/JavaScript, SQLite, and Anthropic Claude.

## Live application

[Open Campus Connect on AWS Lambda](https://o5r37d36qavdegp5jj3532wpmi0ujwcr.lambda-url.us-east-2.on.aws/)


## Staff dashboard

Use the following token to access the Staff Dashboard:

```text
1234
```
## Run locally with Docker

The `.env` file must be located one directory above the `student-helpdesk` project folder and contain:


Build the Docker image:

```bash
cd /Users/nimahomafar/Desktop/student-helpdesk/student-helpdesk
docker build -t campus-connect .
```

Run the container:

```bash
docker run --rm \
  --name campus-connect \
  --env-file ../.env \
  -p 8000:8000 \
  campus-connect
```

Open the local application at [http://localhost:8000](http://localhost:8000).

Stop the container from another terminal with:

```bash
docker stop campus-connect
```
