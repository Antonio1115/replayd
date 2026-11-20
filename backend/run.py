import uvicorn

from app import config
from app.main import create_app

if __name__ == "__main__":
    uvicorn.run(
        create_app(),
        host=config.HOST,
        port=config.PORT,
        # Trust X-Forwarded-For / X-Forwarded-Proto from the hosting proxy, so rate limits see visitors'
        # real addresses and requests that arrived over HTTPS are treated as HTTPS.
        proxy_headers=True,
        forwarded_allow_ips=config.FORWARDED_ALLOW_IPS,
    )
