let input = '';
for await (const chunk of process.stdin) input += chunk;
process.stdout.write(`Read: ${input}`);
process.stderr.write('fixture diagnostic');
process.exitCode = 3;
