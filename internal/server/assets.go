package server

import (
	"bytes"
	"embed"
	"net/http"
	"time"
)

//go:embed web/index.html
var frontend []byte

//go:embed web/project.schema.json
var schema []byte

//go:embed web/*.js web/styles.css
var assets embed.FS

// NewHandler serves the embedded planner and its project schema.
func NewHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", static(
		"index.html", "text/html; charset=utf-8", frontend,
	))
	mux.HandleFunc("GET /project.schema.json", static(
		"project.schema.json", "application/schema+json", schema,
	))
	entries, err := assets.ReadDir("web")
	if err != nil {
		panic(err)
	}
	for _, entry := range entries {
		name := entry.Name()
		data, err := assets.ReadFile("web/" + name)
		if err != nil {
			panic(err)
		}
		contentType := "text/javascript; charset=utf-8"
		if name == "styles.css" {
			contentType = "text/css; charset=utf-8"
		}
		mux.HandleFunc("GET /"+name, static(name, contentType, data))
	}
	return mux
}

func static(filename, contentType string, data []byte) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		http.ServeContent(w, r, filename, time.Time{}, bytes.NewReader(data))
	}
}
