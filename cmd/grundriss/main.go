package main

import (
	"flag"
	"log"
	"net/http"
	"time"

	"grundriss/internal/server"
)

func main() {
	address := flag.String("addr", "127.0.0.1:8080", "HTTP listen address")
	flag.Parse()

	httpServer := &http.Server{
		Addr:              *address,
		Handler:           server.NewHandler(),
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	log.Printf("Grundriss listening on %s", httpServer.Addr)
	log.Fatal(httpServer.ListenAndServe())
}
