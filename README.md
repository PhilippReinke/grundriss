# Grundriss

⚠️ vibe coded

2D-Raumplaner im Browser.

```sh
go run ./cmd/grundriss
```

[Im Browser öffnen](http://127.0.0.1:8080).

## Build

```sh
# Lokal
go build -o grundriss ./cmd/grundriss

# Linux AMD64
mkdir -p dist
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 \
  go build -trimpath -o dist/grundriss-linux-amd64 ./cmd/grundriss
```

Entwürfe lassen sich als JSON importieren und exportieren.
[JSON-Format und Schema](docs/project-format.md)
