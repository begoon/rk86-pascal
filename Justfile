asm8080 := "bunx --bun --no-install asm8080"

default: verify test

install:
    bun install --frozen-lockfile

# build/pascal.bin, .pki, .lst, .sym
build: install
    mkdir -p build
    {{asm8080}} src/pascal.asm -l -o build
    {{asm8080}} src/pascal.asm --format pki --trailer-padding 2 -o build

# byte-for-byte comparison with the published program
verify: build
    cmp build/pascal.pki original/PASCAL.PKI
    @echo "identical to original/PASCAL.PKI"

# behaviour, and the same with every routine moved
test: install
    bun test
