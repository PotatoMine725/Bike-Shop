#!/usr/bin/env bash
# Pre-commit: fail if a .env file (other than .env.example) is staged.
status=0
for f in "$@"; do
  case "$(basename "$f")" in
    .env.example) ;;
    .env | .env.*)
      echo "Do not commit $f"
      status=1
      ;;
  esac
done
exit $status
