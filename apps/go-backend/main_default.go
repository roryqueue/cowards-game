//go:build !localworkshop

package main

import (
	"context"
	"log"
	"net/http"
)

func main() {
	if err := runGoBackendWithDependencies(context.Background(), defaultLiveServerDependencies(), http.ListenAndServe); err != nil {
		log.Fatal(err)
	}
}
