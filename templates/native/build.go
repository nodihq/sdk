//go:build ignore

package main

import (
	"log"
	"os"
	"os/exec"
	"strings"
)

func main() {
	for _, target := range []string{"linux-amd64", "linux-arm64", "darwin-amd64", "darwin-arm64", "windows-amd64"} {
		system, arch, _ := strings.Cut(target, "-")
		output := "{{plugin}}/native/" + target + "/main"
		if system == "windows" {
			output += ".exe"
		}
		cmd := exec.Command("go", "build", "-o", output, ".")
		cmd.Env = append(os.Environ(), "GOOS="+system, "GOARCH="+arch, "CGO_ENABLED=0")
		cmd.Stderr = os.Stderr
		if err := cmd.Run(); err != nil {
			log.Fatal(err)
		}
	}
}
